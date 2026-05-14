import type { ToolCall, ToolResult, RuntimeState, GateDecision, ActionTier } from "../types/runtime-types";
import type { GovernanceGateInterface } from "../runtime/runtime";
import { classifyTool } from "./tier-classifier";
import { logAuditEntry } from "./audit-ledger";
import { createPendingApproval } from "./approval-manager";

// ---------------------------------------------------------------------------
// Governance Gate — Deterministic control plane in the runtime hot path
// Platform layer: persona resolution is injectable
// ---------------------------------------------------------------------------

export type PersonaResolver = (userId: string) => Promise<{ tier1AutoApprove: boolean; persona: string }>;

let personaResolver: PersonaResolver | null = null;

export function setPersonaResolver(resolver: PersonaResolver): void {
  personaResolver = resolver;
}

export class GovernanceGate implements GovernanceGateInterface {
  private maxTier: ActionTier;

  constructor(maxTier: ActionTier = 1) {
    this.maxTier = maxTier;
  }

  async preToolUse(toolCall: ToolCall, state: RuntimeState): Promise<GateDecision> {
    const classification = classifyTool(toolCall.name, toolCall.input);
    const tier = classification.tier;

    await logAuditEntry({
      taskId: state.taskId,
      userId: state.userId,
      agentId: state.agentId,
      actionType: "tool_call",
      toolName: toolCall.name,
      tier,
      inputSummary: JSON.stringify(toolCall.input).substring(0, 300),
      decision: "pending",
      reason: classification.reason,
    });

    if (tier === 0) {
      return { action: "allow", tier };
    }

    if (tier === 1 && personaResolver) {
      const { tier1AutoApprove, persona } = await personaResolver(state.userId);

      if (tier1AutoApprove) {
        await logAuditEntry({
          taskId: state.taskId,
          userId: state.userId,
          agentId: state.agentId,
          actionType: "gate_decision",
          toolName: toolCall.name,
          tier,
          decision: "auto_approve",
          reason: `Persona ${persona} has tier1AutoApprove`,
        });
        return { action: "allow", tier };
      }
    }

    if (tier > this.maxTier) {
      await logAuditEntry({
        taskId: state.taskId,
        userId: state.userId,
        agentId: state.agentId,
        actionType: "gate_decision",
        toolName: toolCall.name,
        tier,
        decision: "block",
        reason: `Tier ${tier} exceeds max allowed ${this.maxTier} for task type ${state.taskType}`,
      });

      return {
        action: "block",
        tier,
        reason: `Action tier ${tier} exceeds maximum allowed tier ${this.maxTier} for this task type`,
      };
    }

    if (tier >= 1) {
      const approvalId = await createPendingApproval({
        taskId: state.taskId,
        userId: state.userId,
        agentId: state.agentId,
        toolName: toolCall.name,
        tier,
        reason: `${toolCall.name} classified as tier ${tier}: ${classification.reason}`,
        toolInput: toolCall.input,
      });

      await logAuditEntry({
        taskId: state.taskId,
        userId: state.userId,
        agentId: state.agentId,
        actionType: "gate_decision",
        toolName: toolCall.name,
        tier,
        decision: "escalate",
        reason: `Requires human approval (tier ${tier})`,
      });

      return {
        action: "escalate",
        tier,
        reason: `${toolCall.name} requires approval (tier ${tier})`,
        approvalId,
        escalationType: "agent_inbox",
      };
    }

    return { action: "allow", tier };
  }

  async postToolUse(toolCall: ToolCall, result: ToolResult, state: RuntimeState): Promise<void> {
    await logAuditEntry({
      taskId: state.taskId,
      userId: state.userId,
      agentId: state.agentId,
      actionType: "tool_result",
      toolName: toolCall.name,
      tier: classifyTool(toolCall.name).tier,
      outputSummary: result.success
        ? `Success: ${result.rowCount ?? 0} rows in ${result.durationMs}ms`
        : `Error: ${result.error?.substring(0, 200)}`,
    });
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createGovernanceGate(maxTier?: ActionTier): GovernanceGate {
  return new GovernanceGate(maxTier);
}
