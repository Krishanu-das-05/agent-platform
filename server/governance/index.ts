// Re-exports from platform governance
export { GovernanceGate, createGovernanceGate, setPersonaResolver } from "../platform/governance/gate";
export type { PersonaResolver } from "../platform/governance/gate";
export { classifyTool, getTierLabel, setTierMap } from "../platform/governance/tier-classifier";
export { logAuditEntry, getTaskAuditTrail, getDailyAuditSummary, setAuditQueryFn } from "../platform/governance/audit-ledger";
export {
  createPendingApproval,
  resolveApproval,
  getApproval,
  getPendingApprovals,
  expireStaleApprovals,
  setApprovalQueryFn,
} from "../platform/governance/approval-manager";
export type { AuditEntry, PendingApproval, ApprovalPolicy, TierClassification } from "../platform/governance/types";
