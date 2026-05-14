import type { ActionTier } from "../types/runtime-types";

// ---------------------------------------------------------------------------
// Governance Gate Types
// ---------------------------------------------------------------------------

export interface AuditEntry {
  taskId: string;
  userId: string;
  agentId: string;
  actionType: "tool_call" | "tool_result" | "gate_decision" | "approval" | "warning";
  toolName?: string;
  tier?: ActionTier;
  inputSummary?: string;
  outputSummary?: string;
  decision?: string;
  reason?: string;
}

export interface PendingApproval {
  id: string;
  taskId: string;
  userId: string;
  agentId: string;
  toolName: string;
  tier: ActionTier;
  reason: string;
  toolInput: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "expired";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ApprovalPolicy {
  taskType: string;
  maxTier: ActionTier;
  autoApproveTier0: boolean;
  autoApproveTier1ForPersonas: string[];
  requireApprovalTier2: boolean;
}

export type TierClassification = {
  tier: ActionTier;
  reason: string;
};
