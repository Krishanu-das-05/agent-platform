/**
 * Centralized frontend constants for deep agent subagents.
 * Single source of truth for labels, colors, and tool display mappings.
 *
 * To add a new subagent, add entries to each map below.
 * The "general-purpose" key is a fallback for unknown agent types.
 */

export const AGENT_COLORS: Record<string, string> = {
  kpi_analyst: "bg-blue-500/15 text-blue-400 border-blue-400/30",
  downtime_analyst: "bg-amber-500/15 text-amber-400 border-amber-400/30",
  screwing_agent: "bg-green-500/15 text-green-400 border-green-400/30",
  "general-purpose": "bg-purple-500/15 text-purple-400 border-purple-400/30",
};

export const AGENT_LABELS: Record<string, string> = {
  kpi_analyst: "KPI",
  downtime_analyst: "Downtime",
  screwing_agent: "Screwing",
  "general-purpose": "General",
};

export const AGENT_DISPLAY_LABELS: Record<string, string> = {
  kpi_analyst: "KPI Analyst",
  downtime_analyst: "Downtime Analyst",
  screwing_agent: "Screwing Agent",
  "general-purpose": "General Agent",
};

export const TOOL_TABLE_LABELS: Record<string, string> = {
  execute_kpi_sql: "KPI",
  execute_downtime_sql: "Downtime",
  execute_screw_sql: "Screw",
};
