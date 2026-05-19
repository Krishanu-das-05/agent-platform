
import type { Server } from "http";
import type {
  TaskType,
  UserContext,
  ModelPreset,
  RuntimeResult,
} from "./types";
import type { AgentSpecialization } from "./types";
import { AgentRuntime } from "./runtime";
import type { RuntimeConfig, GovernanceGateInterface } from "./runtime";
import { createDbStatePersister } from "./runtime";
import { createRuntimeLLM } from "./llm";
import { registerAgentWebSocket, getActiveTask, getActiveTaskCount, getAllActiveTasks } from "./ws";
import { getToolRegistry } from "./tool-registry";
import { query } from "../db/connection";

// Platform initialization
import { setTierMap } from "../platform/governance/tier-classifier";
import { setAuditQueryFn } from "../platform/governance/audit-ledger";
import { setApprovalQueryFn } from "../platform/governance/approval-manager";
import { setPersonaResolver } from "../platform/governance/gate";

// Domain config — dynamic selection via ACTIVE_DOMAIN env var
import { exampleDomainConfig } from "../domain/example/index";
import type { DomainConfig } from "../platform/types/domain-config";

function getActiveDomainConfig(): DomainConfig {
  const domain = process.env.ACTIVE_DOMAIN || "example";

  // Add additional domain imports here when creating new domains:
  // if (domain === "my-domain") return myDomainConfig;

  return exampleDomainConfig;
}

const activeDomainConfig = getActiveDomainConfig();

// Connector registry
import { connectorRegistry } from "../platform/connectors/index";

// Delegation tools (these are part of the agent orchestration layer)
import { delegateTool, delegateParallelTool } from "../agents/tools/delegate-tools";

// Nerve system
import { NerveTriggerEngine } from "../platform/nerve/trigger-engine";
import type { NerveStatus } from "../platform/nerve/trigger-engine";
import { getFeatureFlags } from "../config/feature-flags";

// Memory system
import { InsightVault } from "../platform/memory/insight-vault";
import { SkillRegistry } from "../platform/memory/skill-registry";
import { ContextInjector } from "../platform/memory/context-injector";
import type { MemoryContext } from "../platform/memory/context-injector";
import type { InsightRow } from "../platform/memory/insight-vault";
import type { SkillRow } from "../platform/memory/skill-registry";

// Capability system
import {
  loadToolCapabilities,
  loadWorkflowCapabilities,
  loadMcpCapabilities,
  loadAgentCapabilities,
} from "../platform/capabilities/capability-loader";
import { getCapabilityRegistry } from "../platform/capabilities/capability-registry";

// Watcher & Mission Control
import { getWatcherRuntime } from "../platform/watchers/watcher-runtime";
import { getDefaultWatchers } from "../platform/watchers/execution-watchers";
import { getExecutionStream } from "../platform/mission-control/execution-stream";
import { getOperationalState } from "../platform/mission-control/operational-state";

// Nerve seed
import { seedDefaultTriggers } from "../platform/nerve/seed-triggers";

// ---------------------------------------------------------------------------
// Public API — Agent Runtime
// ---------------------------------------------------------------------------

export interface RunTaskParams {
  taskType: TaskType;
  objective: string;
  userId: string;
  threadId: string;
  agentId?: AgentSpecialization;
  modelPreset?: ModelPreset;
  userContext?: UserContext;
  parentTaskId?: string;
  governanceGate?: GovernanceGateInterface;
}

export async function runTask(params: RunTaskParams): Promise<RuntimeResult> {
  const {
    taskType,
    objective,
    userId,
    threadId,
    agentId = "orchestrator",
    modelPreset = "standard",
    userContext,
    parentTaskId,
    governanceGate,
  } = params;

  const llm = createRuntimeLLM(modelPreset, agentId);
  const persister = createDbStatePersister();

  // Inject memory context if available
  if (contextInjector) {
    try {
      const memCtx = await contextInjector.buildContext(objective);
      if (memCtx.formattedPrompt) {
        llm.setMemoryContext(memCtx.formattedPrompt);
      }
    } catch {}
  }

  const runtime = new AgentRuntime(
    {
      taskType,
      objective,
      userId,
      threadId,
      agentId,
      modelPreset,
      userContext,
      parentTaskId,
    },
    llm,
    governanceGate,
    persister
  );

  const result = await runtime.run();

  // Fire-and-forget: extract insights from completed tasks
  if (result.status === "done" && result.confidence >= 0.7 && insightVault) {
    insightVault.extractAndStore(result.taskId, result.findings, objective).catch(() => {});
  }

  return result;
}

export function createRuntime(
  config: RuntimeConfig,
  governanceGate?: GovernanceGateInterface
): AgentRuntime {
  const llm = createRuntimeLLM(config.modelPreset, config.agentId as AgentSpecialization);
  const persister = createDbStatePersister();
  return new AgentRuntime(config, llm, governanceGate, persister);
}

// ---------------------------------------------------------------------------
// Crash Recovery — Call on server startup
// ---------------------------------------------------------------------------

export async function recoverStaleTasks(): Promise<number> {
  try {
    const staleThreshold = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const result = await query(
      `UPDATE runtime_tasks
       SET status = 'failed', result = jsonb_build_object('error', 'Server restart — task was in-progress')
       WHERE status IN ('running', 'waiting_approval')
         AND last_activity_at < $1`,
      [staleThreshold]
    );
    const count = result.rowCount || 0;
    if (count > 0) {
      console.log(`[agent-runtime] Recovered ${count} stale task(s) on startup`);
    }
    return count;
  } catch (err) {
    console.warn("[agent-runtime] Crash recovery scan failed:", err instanceof Error ? err.message : err);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Platform Initialization — Wires domain config into platform layer
// ---------------------------------------------------------------------------

function initializePlatformWithDomain(): void {
  // Wire DB query function into platform governance modules
  setAuditQueryFn(query);
  setApprovalQueryFn(query);

  // Wire tier map from domain config
  const tierMap: Record<string, number> = {};
  for (const entry of activeDomainConfig.tierMap) {
    tierMap[entry.toolName] = entry.tier;
  }
  setTierMap(tierMap);

  // Wire persona resolver from domain config
  const validPersonas = activeDomainConfig.validPersonas;
  const personaConfigs = activeDomainConfig.personaConfigs;
  const defaultPersona = activeDomainConfig.defaultPersona;

  setPersonaResolver(async (userId: string) => {
    try {
      const result = await query<{ persona_type: string }>(
        `SELECT persona_type FROM user_personas
         WHERE user_id = $1 AND is_active = true
         ORDER BY assigned_at DESC LIMIT 1`,
        [userId]
      );
      if (result.rows.length > 0 && validPersonas.includes(result.rows[0].persona_type)) {
        const persona = result.rows[0].persona_type;
        const config = personaConfigs[persona];
        return { tier1AutoApprove: config.tier1AutoApprove, persona };
      }
    } catch {}
    const config = personaConfigs[defaultPersona];
    return { tier1AutoApprove: config.tier1AutoApprove, persona: defaultPersona };
  });
}

async function registerDomainTools(): Promise<void> {
  const registry = getToolRegistry();

  for (const toolDef of activeDomainConfig.toolDefinitions) {
    await registry.register(toolDef as any);
  }

  await registry.register(delegateTool);
  await registry.register(delegateParallelTool);
}

// ---------------------------------------------------------------------------
// Memory System — Insight Vault + Skill Registry
// ---------------------------------------------------------------------------

let insightVault: InsightVault | null = null;
let skillRegistry: SkillRegistry | null = null;
let contextInjector: ContextInjector | null = null;

async function initMemorySystem(): Promise<void> {
  const flags = await getFeatureFlags();
  if (!flags.insightVaultEnabled) {
    console.log("[memory] Disabled via feature flag (INSIGHT_VAULT_ENABLED)");
    return;
  }

  insightVault = new InsightVault(query, activeDomainConfig.name);
  skillRegistry = new SkillRegistry(query, activeDomainConfig.name);
  contextInjector = new ContextInjector(insightVault, skillRegistry);

  if (activeDomainConfig.skillsDirectory) {
    try {
      await skillRegistry.seedFromDirectory(activeDomainConfig.skillsDirectory);
    } catch (err) {
      console.warn("[memory] Skill seeding failed (non-fatal):", err instanceof Error ? err.message : err);
    }
  }
}

export async function getMemoryContext(objective: string): Promise<MemoryContext | null> {
  if (!contextInjector) return null;
  try {
    return await contextInjector.buildContext(objective);
  } catch {
    return null;
  }
}

export async function extractInsightsFromTask(
  taskId: string,
  findings: Array<{ content: string; confidence: number; type: string }>,
  objective: string
): Promise<void> {
  if (!insightVault) return;
  insightVault.extractAndStore(taskId, findings, objective).catch(() => {});
}

export async function getInsights(limit?: number): Promise<InsightRow[]> {
  if (!insightVault) return [];
  return insightVault.getAll(limit);
}

export async function getSkills(limit?: number): Promise<SkillRow[]> {
  if (!skillRegistry) return [];
  return skillRegistry.getAll(limit);
}

export async function promoteInsightToSkill(insightId: string): Promise<string | null> {
  if (!skillRegistry) return null;
  return skillRegistry.promoteInsightToSkill(insightId);
}

// ---------------------------------------------------------------------------
// Nerve System — Background trigger evaluation
// ---------------------------------------------------------------------------

let nerveEngine: NerveTriggerEngine | null = null;

async function initNerveSystem(): Promise<void> {
  const flags = await getFeatureFlags();
  if (!flags.nerveSystemEnabled) {
    console.log("[nerve] Disabled via feature flag");
    return;
  }

  const workflowRunner = async (params: {
    triggerId: string;
    triggerName: string;
    metricValue: number | null;
    conditionMet: boolean;
    objective: string;
    agentId?: string;
  }) => {
    await runTask({
      taskType: "workflow_execution",
      objective: `[trigger:${params.triggerName}] ${params.objective}`,
      userId: "nerve-system",
      threadId: `nerve-${params.triggerId}-${Date.now()}`,
      agentId: (params.agentId || "orchestrator") as AgentSpecialization,
      modelPreset: "standard",
    });
  };

  nerveEngine = new NerveTriggerEngine(query, workflowRunner);
  nerveEngine.start();
}

export function stopNerveSystem(): void {
  if (nerveEngine) {
    nerveEngine.stop();
    nerveEngine = null;
  }
}

export async function getNerveStatus(): Promise<NerveStatus> {
  if (!nerveEngine) {
    return {
      active: false,
      triggerCount: 0,
      lastThresholdEvalAt: null,
      lastScheduleEvalAt: null,
      recentFires: [],
    };
  }
  return nerveEngine.getStatus();
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

export async function initAgentRuntime(server: Server): Promise<void> {
  initializePlatformWithDomain();
  registerDomainConnectors();
  await registerDomainTools();
  registerAgentWebSocket(server);
  recoverStaleTasks();
  await initMemorySystem();
  await initNerveSystem();
  await initCapabilitySystem();
  initWatcherSystem();

  try {
    await seedDefaultTriggers();
  } catch (err) {
    console.warn("[nerve] Seed triggers failed (non-fatal):", err instanceof Error ? err.message : err);
  }

  printStartupStatus();
}

function initWatcherSystem(): void {
  try {
    const watcherRuntime = getWatcherRuntime();
    for (const watcher of getDefaultWatchers()) {
      watcherRuntime.registerWatcher(watcher);
    }

    // Bridge watcher events to execution stream
    watcherRuntime.on("*", (event) => {
      const stream = getExecutionStream();
      const ops = getOperationalState();
      if (event.type === "node_post_execute") {
        ops.recordNodeExecuted();
      }
    });

    console.log(`[watchers] Registered ${getDefaultWatchers().length} execution watchers`);
  } catch (err) {
    console.warn("[watchers] Init failed (non-fatal):", err instanceof Error ? err.message : err);
  }
}

async function initCapabilitySystem(): Promise<void> {
  try {
    const registry = getCapabilityRegistry();

    registry.setPersistFunction(async (records) => {
      for (const rec of records) {
        if (rec.telemetry.executionCount === 0) continue;
        try {
          await query(
            `INSERT INTO capability_telemetry (id, name, category, execution_count, avg_latency_ms, success_count, failure_count, last_executed_at, last_error, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
             ON CONFLICT (id) DO UPDATE SET
               execution_count = $4, avg_latency_ms = $5, success_count = $6,
               failure_count = $7, last_executed_at = $8, last_error = $9, updated_at = NOW()`,
            [
              rec.id, rec.name, rec.category,
              rec.telemetry.executionCount, rec.telemetry.avgLatencyMs,
              rec.telemetry.successCount, rec.telemetry.failureCount,
              rec.telemetry.lastExecutedAt, rec.telemetry.lastError,
            ]
          );
        } catch {}
      }
    });

    const toolCount = await loadToolCapabilities();
    const agentCount = await loadAgentCapabilities();
    const mcpCount = await loadMcpCapabilities();
    let wfCount = 0;
    try {
      wfCount = await loadWorkflowCapabilities(query);
    } catch {}
    const total = toolCount + agentCount + mcpCount + wfCount;
    if (total > 0) {
      console.log(`[capabilities] Loaded ${total} capabilities (${toolCount} tools, ${agentCount} agents, ${mcpCount} MCP, ${wfCount} workflows)`);
    }

    // Periodic telemetry flush every 5 minutes
    setInterval(() => { registry.persist().catch(() => {}); }, 5 * 60 * 1000);
  } catch (err) {
    console.warn("[capabilities] Init failed (non-fatal):", err instanceof Error ? err.message : err);
  }
}

function registerDomainConnectors(): void {
  for (const connector of activeDomainConfig.connectors) {
    connectorRegistry.register(connector);
  }
}

function printStartupStatus(): void {
  const lines: string[] = [];

  let domainStatus = '✗ Unknown domain';
  try {
    const desc = activeDomainConfig.verticalDescription || activeDomainConfig.name;
    domainStatus = `✓ ${desc}`;
  } catch { domainStatus = '✗ Domain load failed'; }

  let runtimeStatus = '✓ Agent runtime active';
  try {
    const toolCount = getToolRegistry().getCount();
    runtimeStatus = `✓ Runtime active (${toolCount} tools)`;
  } catch { runtimeStatus = '✗ Agent runtime failed'; }

  let connectorStatus = '○ No connectors';
  try {
    const count = connectorRegistry.list().length;
    connectorStatus = count > 0
      ? `✓ ${count} connector${count > 1 ? 's' : ''} registered`
      : '○ No connectors';
  } catch { connectorStatus = '✗ Connector error'; }

  let memoryStatus = '○ Memory system disabled';
  try {
    if (skillRegistry) {
      memoryStatus = '✓ Memory system active';
    }
  } catch { memoryStatus = '✗ Memory error'; }

  let nerveStatus = '○ Nerve system disabled';
  try {
    if (nerveEngine) {
      nerveStatus = '✓ Engine started';
    }
  } catch { nerveStatus = '✗ Nerve error'; }

  let vaultStatus = '○ Insight vault disabled';
  try {
    if (insightVault) {
      vaultStatus = '✓ Insight vault active';
    }
  } catch { vaultStatus = '✗ Vault error'; }

  let capabilityStatus = '○ No capabilities';
  try {
    const capCount = getCapabilityRegistry().getCount();
    capabilityStatus = capCount > 0
      ? `✓ ${capCount} capabilities loaded`
      : '○ No capabilities';
  } catch { capabilityStatus = '✗ Capability error'; }

  let watcherStatus = '○ No watchers';
  try {
    const watcherCount = getWatcherRuntime().getWatchers().length;
    watcherStatus = watcherCount > 0
      ? `✓ ${watcherCount} watchers active`
      : '○ No watchers';
  } catch { watcherStatus = '✗ Watcher error'; }

  lines.push('╔═══════════════════════════════════════╗');
  lines.push('║       Platform Ready                  ║');
  lines.push('╠═══════════════════════════════════════╣');
  lines.push(`║  Domain:     ${domainStatus.padEnd(24)}║`);
  lines.push(`║  Runtime:    ${runtimeStatus.padEnd(24)}║`);
  lines.push(`║  Connectors: ${connectorStatus.padEnd(24)}║`);
  lines.push(`║  Capability: ${capabilityStatus.padEnd(24)}║`);
  lines.push(`║  Watchers:   ${watcherStatus.padEnd(24)}║`);
  lines.push(`║  Memory:     ${memoryStatus.padEnd(24)}║`);
  lines.push(`║  Nerve:      ${nerveStatus.padEnd(24)}║`);
  lines.push(`║  Vault:      ${vaultStatus.padEnd(24)}║`);
  lines.push('╚═══════════════════════════════════════╝');

  console.log('\n' + lines.join('\n') + '\n');
}

// ---------------------------------------------------------------------------
// Re-exports
// ---------------------------------------------------------------------------

export { AgentRuntime } from "./runtime";
export type { RuntimeConfig, GovernanceGateInterface, LLMInterface } from "./runtime";
export { getToolRegistry } from "./tool-registry";
export { getToolExecutor } from "./tool-executor";
export { getActiveTask, getActiveTaskCount, getAllActiveTasks } from "./ws";
export type { RuntimeEvent } from "./event-emitter";
export { onMissionControlBatch, offMissionControlBatch } from "./event-emitter";
export { getCapabilityRegistry } from "../platform/capabilities/capability-registry";
export * from "./types";
