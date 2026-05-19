import type { CapabilityDefinition, CapabilityExecutionResult, RiskLevel } from "./capability-types";
import { getCapabilityRegistry } from "./capability-registry";
import { getToolRegistry } from "../runtime/tool-registry";
import { getToolExecutor } from "../runtime/tool-executor";
import { connectorRegistry } from "../connectors/index";
import type { McpConfig } from "../connectors/types";
import type { ToolDefinition, ActionTier } from "../types/runtime-types";
import { v4 as uuidv4 } from "uuid";

function tierToRisk(tier: ActionTier): RiskLevel {
  if (tier === 0) return "low";
  if (tier === 1) return "medium";
  return "high";
}

export async function loadToolCapabilities(): Promise<number> {
  const registry = getCapabilityRegistry();
  const toolRegistry = getToolRegistry();
  const tools = toolRegistry.getAll();
  let count = 0;

  for (const tool of tools) {
    const id = `tool:${tool.name}`;
    if (registry.has(id)) continue;

    const def: CapabilityDefinition = {
      id,
      name: tool.name,
      description: tool.description,
      category: "tool",
      inputSchema: tool.inputSchema,
      tags: [tool.domain, ...tool.allowedAgents],
      execution: { type: "tool", target: tool.name },
      metadata: {
        domain: tool.domain,
        riskLevel: tierToRisk(tool.tier),
      },
    };

    const executor = async (input: Record<string, unknown>): Promise<CapabilityExecutionResult> => {
      const result = await getToolExecutor().execute({ id: uuidv4(), name: tool.name, input });
      return { success: result.success, data: result.data, durationMs: result.durationMs, error: result.error };
    };

    await registry.register(def, executor);
    count++;
  }

  return count;
}

export async function loadWorkflowCapabilities(
  queryFn: <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[] }>
): Promise<number> {
  const registry = getCapabilityRegistry();
  let count = 0;

  try {
    const result = await queryFn<{
      id: string; name: string; description: string; definition: any; is_active: boolean;
    }>(`SELECT id, name, description, definition, is_active FROM workflows WHERE is_active = true`);

    for (const wf of result.rows) {
      const id = `workflow:${wf.id}`;
      if (registry.has(id)) continue;

      const triggerType = wf.definition?.trigger?.type || "manual";
      const tags = ["workflow", triggerType];
      if (wf.definition?.action?.agentId) tags.push(wf.definition.action.agentId);

      const def: CapabilityDefinition = {
        id,
        name: wf.name,
        description: wf.description || `Workflow: ${wf.name}`,
        category: "workflow",
        inputSchema: {
          type: "object",
          properties: {
            context: { type: "object", description: "Runtime context for the workflow" },
          },
        },
        tags,
        execution: { type: "workflow", target: wf.id },
        metadata: {
          domain: "workflow",
          riskLevel: "medium",
        },
      };

      await registry.register(def);
      count++;
    }
  } catch {
    // DB may not be ready
  }

  return count;
}

export async function loadMcpCapabilities(): Promise<number> {
  const registry = getCapabilityRegistry();
  const connectors = connectorRegistry.list().filter((c) => c.type === "mcp");
  let count = 0;

  for (const connector of connectors) {
    const mcpConfig = connector.config as McpConfig;

    for (const toolName of mcpConfig.toolNames) {
      const id = `mcp:${connector.id}:${toolName}`;
      if (registry.has(id)) continue;

      const def: CapabilityDefinition = {
        id,
        name: `${connector.name}/${toolName}`,
        description: `MCP tool "${toolName}" from ${connector.name} server`,
        category: "connector",
        tags: ["mcp", connector.id, toolName],
        execution: { type: "mcp", target: `${connector.id}:${toolName}` },
        metadata: {
          domain: "mcp",
          riskLevel: "medium",
        },
      };

      const executor = async (input: Record<string, unknown>): Promise<CapabilityExecutionResult> => {
        const result = await connectorRegistry.execute({
          connectorId: connector.id,
          query: toolName,
          params: [input],
        });
        return { success: true, data: result.rows, durationMs: result.executionMs };
      };

      await registry.register(def, executor);
      count++;
    }
  }

  return count;
}

export async function loadAgentCapabilities(): Promise<number> {
  const registry = getCapabilityRegistry();
  let count = 0;

  const agents = [
    { id: "orchestrator", name: "Orchestrator", description: "Multi-domain investigation coordinator. Delegates to specialists and synthesizes findings." },
    { id: "kpi_analyst", name: "KPI Analyst", description: "Production KPI analysis: OEE, availability, delta, loss categories, shift indicators." },
    { id: "downtime_analyst", name: "Downtime Analyst", description: "Downtime event analysis: durations, classifications, station impact, patterns." },
    { id: "mrs_analyst", name: "MRS Analyst", description: "Screw quality and MRS data analysis: torque, angle, fault codes, orders." },
    { id: "quality_analyst", name: "Quality Analyst", description: "Cross-domain quality correlation: NIO rates, screw faults vs downtime patterns." },
  ];

  for (const agent of agents) {
    const id = `agent:${agent.id}`;
    if (registry.has(id)) continue;

    const def: CapabilityDefinition = {
      id,
      name: agent.name,
      description: agent.description,
      category: "agent",
      inputSchema: {
        type: "object",
        properties: {
          objective: { type: "string", description: "Investigation objective" },
        },
        required: ["objective"],
      },
      tags: ["agent", agent.id],
      execution: { type: "agent", target: agent.id },
      metadata: {
        domain: "system",
        riskLevel: "low",
      },
    };

    await registry.register(def);
    count++;
  }

  return count;
}

export async function registerWorkflowAsCapability(
  workflowId: string,
  name: string,
  description: string,
  definition: any
): Promise<void> {
  const registry = getCapabilityRegistry();
  const id = `workflow:${workflowId}`;

  if (registry.has(id)) {
    registry.unregister(id);
  }

  const triggerType = definition?.trigger?.type || "manual";
  const tags = ["workflow", triggerType];
  if (definition?.action?.agentId) tags.push(definition.action.agentId);

  const def: CapabilityDefinition = {
    id,
    name,
    description: description || `Workflow: ${name}`,
    category: "workflow",
    inputSchema: {
      type: "object",
      properties: {
        context: { type: "object", description: "Runtime context for the workflow" },
      },
    },
    tags,
    execution: { type: "workflow", target: workflowId },
    metadata: {
      domain: "workflow",
      riskLevel: "medium",
    },
  };

  await registry.register(def);
}

export async function registerMcpToolAsCapability(
  connectorId: string,
  connectorName: string,
  toolName: string,
  toolDescription?: string
): Promise<void> {
  const registry = getCapabilityRegistry();
  const id = `mcp:${connectorId}:${toolName}`;

  if (registry.has(id)) return;

  const def: CapabilityDefinition = {
    id,
    name: `${connectorName}/${toolName}`,
    description: toolDescription || `MCP tool "${toolName}" from ${connectorName}`,
    category: "connector",
    tags: ["mcp", connectorId, toolName],
    execution: { type: "mcp", target: `${connectorId}:${toolName}` },
    metadata: {
      domain: "mcp",
      riskLevel: "medium",
    },
  };

  const executor = async (input: Record<string, unknown>): Promise<CapabilityExecutionResult> => {
    const result = await connectorRegistry.execute({
      connectorId,
      query: toolName,
      params: [input],
    });
    return { success: true, data: result.rows, durationMs: result.executionMs };
  };

  await registry.register(def, executor);
}
