import type { TierMapEntry } from "../../platform/types/domain-config";
import type { ActionTier } from "../../platform/types/runtime-types";

// ---------------------------------------------------------------------------
// FactoryMind Tier Map — Static tool classifications
// ---------------------------------------------------------------------------

export const TIER_MAP: Record<string, ActionTier> = {
  // Tier 0: Read-only data retrieval
  execute_kpi_sql: 0,
  execute_downtime_sql: 0,
  execute_mrs_sql: 0,
  execute_general_sql: 0,
  lookup_fault_code: 0,
  delegate: 0,
  delegate_parallel: 0,

  // Tier 1: Advisory actions
  save_user_skill: 1,
  propose_insight: 1,
  generate_report: 1,
  create_case_file: 1,
  propose_workflow: 1,

  // Tier 2: Actuation
  activate_workflow: 2,
  send_notification: 2,
  update_threshold: 2,
  execute_workflow_action: 2,
};

export const TIER_MAP_ENTRIES: TierMapEntry[] = Object.entries(TIER_MAP).map(
  ([toolName, tier]) => ({ toolName, tier })
);
