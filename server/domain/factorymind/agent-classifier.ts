// ---------------------------------------------------------------------------
// FactoryMind Agent Classifier — Route objectives to specialist agents
// ---------------------------------------------------------------------------

import type { AgentSpecialization } from "../../agent-runtime/types";

export function classifyAgent(objective: string): AgentSpecialization {
  const lower = objective.toLowerCase();
  if (lower.includes("screw") || lower.includes("bolt") || lower.includes("torque") || lower.includes("mrs") || lower.includes("nio") || lower.includes("checkpoint") || lower.includes("fault code")) {
    return "mrs_analyst";
  }
  if (lower.includes("oee") || lower.includes("kpi") || lower.includes("output") || lower.includes("production count") || lower.includes("delta") || lower.includes("losses")) {
    return "kpi_analyst";
  }
  if (lower.includes("downtime") || lower.includes("stoppage") || lower.includes("availability")) {
    return "downtime_analyst";
  }
  if (lower.includes("quality") || lower.includes("fault") || lower.includes("defect") || lower.includes("rework")) {
    return "quality_analyst";
  }
  return "orchestrator";
}
