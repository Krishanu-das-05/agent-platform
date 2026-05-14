// Re-exports from platform governance
export {
  createPendingApproval,
  resolveApproval,
  getApproval,
  getPendingApprovals,
  expireStaleApprovals,
  setApprovalQueryFn,
} from "../platform/governance/approval-manager";
