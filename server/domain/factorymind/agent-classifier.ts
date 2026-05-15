// ---------------------------------------------------------------------------
// FactoryMind Agent Classifier — Route objectives to specialist agents
// ---------------------------------------------------------------------------

import type { AgentSpecialization } from "../../agent-runtime/types";

const AREA_CODES = /\b(EL1|EL2|HZ1|HZ2|FW4|AM1|AM2|MO1|MO2|TA1|TA2|LK1|LK2)\b/i;

function needsOrchestrator(lower: string, original: string): boolean {
  if (/\bwhy\b/.test(lower)) return true;
  if (/\b(cause|reason|root cause)\b/.test(lower)) return true;
  if (/\b(investigate|investigation|analysis|analyze|analyse)\b/.test(lower)) return true;
  if (/\bcompare\b/.test(lower) && /\b(week|day|shift|period|month)\b/.test(lower)) return true;
  if (AREA_CODES.test(original)) return true;
  return false;
}

export function classifyAgent(objective: string): AgentSpecialization {
  const lower = objective.toLowerCase();

  if (needsOrchestrator(lower, objective)) {
    return "orchestrator";
  }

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
