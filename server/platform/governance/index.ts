export { GovernanceGate, createGovernanceGate, setPersonaResolver } from "./gate";
export type { PersonaResolver } from "./gate";
export { classifyTool, getTierLabel, setTierMap } from "./tier-classifier";
export { logAuditEntry, getTaskAuditTrail, getDailyAuditSummary, setAuditQueryFn } from "./audit-ledger";
export {
  createPendingApproval,
  resolveApproval,
  getApproval,
  getPendingApprovals,
  expireStaleApprovals,
  setApprovalQueryFn,
} from "./approval-manager";
export type { AuditEntry, PendingApproval, ApprovalPolicy, TierClassification } from "./types";
