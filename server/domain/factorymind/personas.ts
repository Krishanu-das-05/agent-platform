import type { PersonaConfig } from "../../platform/types/domain-config";

// ---------------------------------------------------------------------------
// FactoryMind Persona Definitions — Mercedes-Benz Hall 46
// ---------------------------------------------------------------------------

export type PersonaType =
  | "shift_supervisor"
  | "quality_engineer"
  | "plant_manager"
  | "maintenance_engineer";

export const VALID_PERSONAS: PersonaType[] = [
  "shift_supervisor",
  "quality_engineer",
  "plant_manager",
  "maintenance_engineer",
];

export const DEFAULT_PERSONA: PersonaType = "shift_supervisor";

export const PERSONA_CONFIGS: Record<PersonaType, PersonaConfig> = {
  shift_supervisor: {
    type: "shift_supervisor",
    label: "Shift Supervisor",
    defaultView: "calendar",
    defaultTimeRange: "current_shift",
    visibleMetrics: ["oee", "downtime", "orders"],
    alertThresholds: { nio: 3.0, oee: 0.80 },
    inboxFilters: ["case_files", "alerts"],
    accentColor: "blue",
    tier1AutoApprove: false,
    dashboardWidgets: ["current_shift_oee", "active_alerts", "pending_approvals"],
  },
  quality_engineer: {
    type: "quality_engineer",
    label: "Quality Engineer",
    defaultView: "stations",
    defaultTimeRange: "today",
    visibleMetrics: ["nio", "fault_codes", "screw_measurements"],
    alertThresholds: { nio: 1.5, faultDiversity: 3 },
    inboxFilters: ["case_files", "skill_proposals"],
    accentColor: "amber",
    tier1AutoApprove: false,
    dashboardWidgets: ["nio_trend", "fault_heatmap", "top_fault_codes"],
  },
  plant_manager: {
    type: "plant_manager",
    label: "Plant Manager",
    defaultView: "insights",
    defaultTimeRange: "week",
    visibleMetrics: ["oee", "production_output", "quality_summary"],
    alertThresholds: { oee: 0.75, dailyTarget: 0.95 },
    inboxFilters: ["all"],
    accentColor: "green",
    tier1AutoApprove: true,
    dashboardWidgets: ["weekly_oee_trend", "insight_vault_summary", "workflow_health"],
  },
  maintenance_engineer: {
    type: "maintenance_engineer",
    label: "Maintenance Engineer",
    defaultView: "stations",
    defaultTimeRange: "today",
    visibleMetrics: ["downtime", "fault_codes", "equipment_health"],
    alertThresholds: { downtimeDuration: 30, toolAge: 5 },
    inboxFilters: ["alerts", "case_files"],
    accentColor: "red",
    tier1AutoApprove: false,
    dashboardWidgets: ["downtime_pareto", "equipment_health", "pending_maintenance"],
  },
};
