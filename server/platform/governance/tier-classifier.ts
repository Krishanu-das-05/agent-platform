import type { ActionTier } from "../types/runtime-types";
import type { TierClassification } from "./types";

// ---------------------------------------------------------------------------
// Tier Classifier — Deterministic action classification
// Platform layer: uses a tier map that can be extended by domain config
// ---------------------------------------------------------------------------

let tierMap: Record<string, ActionTier> = {};

export function setTierMap(map: Record<string, ActionTier>): void {
  tierMap = { ...map };
}

export function classifyTool(toolName: string, toolInput?: Record<string, unknown>): TierClassification {
  const staticTier = tierMap[toolName];
  if (staticTier !== undefined) {
    return { tier: staticTier, reason: `Static classification: ${toolName} is tier ${staticTier}` };
  }

  if (toolName.includes("sql") || toolName.includes("query")) {
    return classifySqlTier(toolInput);
  }

  if (toolName.includes("lookup") || toolName.includes("get") || toolName.includes("fetch") || toolName.includes("list")) {
    return { tier: 0, reason: "Read-only pattern detected in tool name" };
  }

  if (toolName.includes("create") || toolName.includes("propose") || toolName.includes("save") || toolName.includes("generate")) {
    return { tier: 1, reason: "Advisory/creation pattern detected in tool name" };
  }

  if (toolName.includes("send") || toolName.includes("activate") || toolName.includes("update") || toolName.includes("delete")) {
    return { tier: 2, reason: "Actuation pattern detected in tool name" };
  }

  return { tier: 1, reason: "Unknown tool — defaulting to tier 1 (advisory)" };
}

function classifySqlTier(input?: Record<string, unknown>): TierClassification {
  if (!input || !input.query) {
    return { tier: 0, reason: "SQL tool with no query input" };
  }

  const sql = String(input.query).trim().toUpperCase();

  if (/^\s*(SELECT|WITH)\b/.test(sql)) {
    return { tier: 0, reason: "Read-only SELECT query" };
  }

  if (/\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/.test(sql)) {
    return { tier: 2, reason: "Write/DDL SQL detected" };
  }

  return { tier: 0, reason: "SQL query (assumed read-only)" };
}

export function getTierLabel(tier: ActionTier): string {
  switch (tier) {
    case 0: return "READ";
    case 1: return "ADVISE";
    case 2: return "ACT";
  }
}
