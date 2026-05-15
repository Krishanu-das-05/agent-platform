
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

// Domain config
import { factoryMindConfig } from "../domain/factorymind/index";
import { TOOL_DEFINITIONS } from "../domain/factorymind/tools";
import { TIER_MAP } from "../domain/factorymind/tier-map";
import { PERSONA_CONFIGS, VALID_PERSONAS, DEFAULT_PERSONA } from "../domain/factorymind/personas";
import type { PersonaType } from "../domain/factorymind/personas";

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
  setTierMap(TIER_MAP);

  // Wire persona resolver from domain config
  setPersonaResolver(async (userId: string) => {
    try {
      const result = await query<{ persona_type: string }>(
        `SELECT persona_type FROM user_personas
         WHERE user_id = $1 AND is_active = true
         ORDER BY assigned_at DESC LIMIT 1`,
        [userId]
      );
      if (result.rows.length > 0 && VALID_PERSONAS.includes(result.rows[0].persona_type as PersonaType)) {
        const persona = result.rows[0].persona_type as PersonaType;
        const config = PERSONA_CONFIGS[persona];
        return { tier1AutoApprove: config.tier1AutoApprove, persona };
      }
    } catch {}
    const config = PERSONA_CONFIGS[DEFAULT_PERSONA];
    return { tier1AutoApprove: config.tier1AutoApprove, persona: DEFAULT_PERSONA };
  });

  console.log(`[platform] Initialized with domain: ${factoryMindConfig.name}`);
}

async function registerDomainTools(): Promise<void> {
  const registry = getToolRegistry();

  // Register domain tools
  for (const toolDef of TOOL_DEFINITIONS) {
    await registry.register(toolDef as any);
  }

  // Register delegation tools (orchestration layer)
  await registry.register(delegateTool);
  await registry.register(delegateParallelTool);

  console.log(`[agent-runtime] Registered ${registry.getCount()} tools`);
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

  insightVault = new InsightVault(query, factoryMindConfig.name);
  skillRegistry = new SkillRegistry(query, factoryMindConfig.name);
  contextInjector = new ContextInjector(insightVault, skillRegistry);

  if (factoryMindConfig.skillsDirectory) {
    try {
      await skillRegistry.seedFromDirectory(factoryMindConfig.skillsDirectory);
    } catch (err) {
      console.warn("[memory] Skill seeding failed (non-fatal):", err instanceof Error ? err.message : err);
    }
  }

  console.log("[memory] Insight vault and skill registry initialized");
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
  printStartupStatus();
}

function registerDomainConnectors(): void {
  for (const connector of factoryMindConfig.connectors) {
    connectorRegistry.register(connector);
  }
}

function printStartupStatus(): void {
  const lines: string[] = [];

  let runtimeStatus = '✓ Agent runtime active';
  try {
    const toolCount = getToolRegistry().getCount();
    runtimeStatus = `✓ Agent runtime active (${toolCount} tools)`;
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

  lines.push('╔═══════════════════════════════════════╗');
  lines.push('║     FactoryMind Platform Ready        ║');
  lines.push('╠═══════════════════════════════════════╣');
  lines.push(`║  Runtime:    ${runtimeStatus.padEnd(24)}║`);
  lines.push(`║  Connectors: ${connectorStatus.padEnd(24)}║`);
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
export * from "./types";
