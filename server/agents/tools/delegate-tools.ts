import type { ToolDefinition, ToolResult, AgentSpecialization, SubagentResult } from "../../agent-runtime/types";
import { runSpecialist, runSpecialistsParallel } from "../agent-factory";
import { broadcastToMissionControl } from "../../agent-runtime/event-emitter";

// ---------------------------------------------------------------------------
// Delegation Tools — Used by the orchestrator to spawn specialist subagents
// ---------------------------------------------------------------------------

const VALID_SPECIALIZATIONS: AgentSpecialization[] = [
  "kpi_analyst",
  "downtime_analyst",
  "mrs_analyst",
  "quality_analyst",
];

function formatSubagentResult(result: SubagentResult): string {
  if (result.error) {
    return `[${result.specialization}] FAILED (${result.durationMs}ms): ${result.error}`;
  }
  const findingsSummary = result.findings.length > 0
    ? result.findings.map((f) => `  - [${f.type}] ${f.content}`).join("\n")
    : "  (no structured findings)";

  return [
    `[${result.specialization}] conf=${result.confidence.toFixed(2)}, iters=${result.iterationsUsed}, ${result.durationMs}ms`,
    `Summary: ${result.summary.substring(0, 800)}`,
    `Findings:`,
    findingsSummary,
  ].join("\n");
}

let currentParentContext: { userId: string; threadId: string; parentTaskId: string } | null = null;

export function setDelegationContext(ctx: { userId: string; threadId: string; parentTaskId: string }): void {
  currentParentContext = ctx;
}

export const delegateTool: ToolDefinition = {
  name: "delegate",
  description:
    "Delegate an investigation to a specialist subagent. Use when you need focused analysis from a specific domain. " +
    "Available specialists: kpi_analyst (production KPIs, OEE, delta), downtime_analyst (downtime events, classifications), " +
    "mrs_analyst (screw quality, orders, faults), quality_analyst (cross-domain quality correlation). " +
    "Provide a clear, specific objective with date ranges and filters.",
  inputSchema: {
    type: "object",
    properties: {
      specialization: {
        type: "string",
        enum: VALID_SPECIALIZATIONS,
        description: "Which specialist to delegate to",
      },
      objective: {
        type: "string",
        description: "Clear investigation objective. Include: time period, station/line filters, what data format to return.",
      },
    },
    required: ["specialization", "objective"],
  },
  tier: 0,
  domain: "system",
  allowedAgents: ["orchestrator"],
  execute: async (input) => {
    const startTime = Date.now();
    const specialization = input.specialization as AgentSpecialization;
    const objective = input.objective as string;

    if (!VALID_SPECIALIZATIONS.includes(specialization)) {
      return {
        success: false,
        type: "error" as const,
        data: null,
        durationMs: Date.now() - startTime,
        error: `Invalid specialization: ${specialization}. Valid: ${VALID_SPECIALIZATIONS.join(", ")}`,
      };
    }

    if (!currentParentContext) {
      return {
        success: false,
        type: "error" as const,
        data: null,
        durationMs: Date.now() - startTime,
        error: "No delegation context set. This tool can only be used within an orchestrator task.",
      };
    }

    broadcastToMissionControl({
      type: "subagent_spawned",
      agentId: specialization,
      specialization,
      objective: objective.substring(0, 200),
    });

    const result = await runSpecialist(specialization, objective, currentParentContext);

    broadcastToMissionControl({
      type: "subagent_done",
      agentId: result.agentId,
      findingsCount: result.findings.length,
      durationMs: result.durationMs,
    });

    const formatted = formatSubagentResult(result);

    return {
      success: !result.error,
      type: "sql_result" as const,
      data: formatted,
      rowCount: result.findings.length,
      durationMs: Date.now() - startTime,
      error: result.error,
    };
  },
};

export const delegateParallelTool: ToolDefinition = {
  name: "delegate_parallel",
  description:
    "Delegate investigations to MULTIPLE specialists in parallel. Use when the question spans multiple domains. " +
    "Available specialists: kpi_analyst, downtime_analyst, mrs_analyst, quality_analyst. " +
    "Each task needs a specialization and clear objective with date ranges/filters. Max 4 parallel agents.",
  inputSchema: {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            specialization: {
              type: "string",
              enum: VALID_SPECIALIZATIONS,
              description: "Which specialist",
            },
            objective: {
              type: "string",
              description: "Clear investigation objective for this specialist",
            },
          },
          required: ["specialization", "objective"],
        },
        description: "Array of delegation tasks (max 4)",
      },
    },
    required: ["tasks"],
  },
  tier: 0,
  domain: "system",
  allowedAgents: ["orchestrator"],
  execute: async (input) => {
    const startTime = Date.now();
    const tasks = input.tasks as Array<{ specialization: AgentSpecialization; objective: string }>;

    if (!tasks || tasks.length === 0) {
      return {
        success: false,
        type: "error" as const,
        data: null,
        durationMs: Date.now() - startTime,
        error: "No tasks provided. Provide at least one delegation task.",
      };
    }

    if (!currentParentContext) {
      return {
        success: false,
        type: "error" as const,
        data: null,
        durationMs: Date.now() - startTime,
        error: "No delegation context set.",
      };
    }

    for (const task of tasks) {
      broadcastToMissionControl({
        type: "subagent_spawned",
        agentId: task.specialization,
        specialization: task.specialization as AgentSpecialization,
        objective: task.objective.substring(0, 200),
      });
    }

    const results = await runSpecialistsParallel(tasks, currentParentContext);

    for (const result of results) {
      broadcastToMissionControl({
        type: "subagent_done",
        agentId: result.agentId,
        findingsCount: result.findings.length,
        durationMs: result.durationMs,
      });
    }

    const formatted = results.map(formatSubagentResult).join("\n\n---\n\n");
    const successCount = results.filter((r) => !r.error).length;

    return {
      success: successCount > 0,
      type: "sql_result" as const,
      data: formatted,
      rowCount: results.reduce((sum, r) => sum + r.findings.length, 0),
      durationMs: Date.now() - startTime,
      error: successCount === 0 ? "All subagents failed" : undefined,
    };
  },
};
