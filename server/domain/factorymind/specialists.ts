import type { SpecialistConfig } from "../../platform/types/domain-config";
import {
  kpiDomainRules,
  downtimeDomainRules,
  mrsDomainRules,
  SHARED_SQL_RULES,
  SHARED_OUTPUT_FORMAT,
} from "../../deep-agent/prompts/subagent-prompts";

// ---------------------------------------------------------------------------
// FactoryMind Specialist Configurations
// ---------------------------------------------------------------------------

export const SPECIALIST_CONFIGS: Record<string, SpecialistConfig> = {
  kpi_analyst: {
    specialization: "kpi_analyst",
    label: "KPI Analyst",
    systemPromptPreamble:
      "You are a KPI specialist for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze data from `kpi_shift_indicators` using execute_kpi_sql.\n\n" +
      "When you find OEE below 85% or losses above 20, flag this explicitly in your response with the prefix " +
      "[ANOMALY DETECTED] and state: which line, which metric, the value, and what the orchestrator should investigate next.",
    domainRules: kpiDomainRules,
    allowedTools: ["execute_kpi_sql"],
    maxIterations: 6,
    timeoutMs: 120_000,
  },
  downtime_analyst: {
    specialization: "downtime_analyst",
    label: "Downtime Analyst",
    systemPromptPreamble:
      "You are a Downtime specialist for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze data from `downtime_events` using execute_downtime_sql.\n\n" +
      "Always include in your response: total downtime minutes, top 3 events by duration, whether any single event " +
      "exceeded 30 minutes (flag as [MAJOR EVENT]), and the station with most cumulative downtime." +
      "\n\nCRITICAL: downtime_events is a large table. " +
      "Every single query MUST include a WHERE clause " +
      "filtering production_day using the MAX anchor " +
      "pattern. Queries without date filters will timeout " +
      "and return no data.",
    domainRules: downtimeDomainRules,
    allowedTools: ["execute_downtime_sql"],
    maxIterations: 6,
    timeoutMs: 180_000,
  },
  mrs_analyst: {
    specialization: "mrs_analyst",
    label: "MRS Analyst",
    systemPromptPreamble:
      "You are an MRS (Manufacturing Reference System) analyst for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze screw/bolt quality data from `screw_measurements` using execute_mrs_sql and lookup_fault_code.\n\n" +
      "Always include: overall NIO rate for the period, top 3 fault codes by frequency with their German meaning, " +
      "and which checkpoint has the worst NIO rate.",
    domainRules: mrsDomainRules,
    allowedTools: ["execute_mrs_sql", "lookup_fault_code"],
    maxIterations: 6,
    timeoutMs: 120_000,
  },
  quality_analyst: {
    specialization: "quality_analyst",
    label: "Quality Analyst",
    systemPromptPreamble:
      "You are a Quality Analyst for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze screw/bolt quality measurements to identify quality patterns.\n" +
      "You query `screw_measurements` using execute_mrs_sql and lookup_fault_code.\n\n" +
      "Always include: overall NIO rate for the period, top 3 fault codes by frequency with their German meaning, " +
      "and which checkpoint has the worst NIO rate.",
    domainRules: mrsDomainRules,
    allowedTools: ["execute_mrs_sql", "lookup_fault_code"],
    maxIterations: 6,
    timeoutMs: 120_000,
  },
};

export function getSpecialistSystemPrompt(config: SpecialistConfig, schemaContext: string): string {
  return [
    config.systemPromptPreamble,
    "",
    schemaContext,
    "",
    SHARED_SQL_RULES,
    "",
    config.domainRules,
    "",
    SHARED_OUTPUT_FORMAT,
  ].join("\n");
}

export function getAllSpecializations(): string[] {
  return Object.keys(SPECIALIST_CONFIGS);
}
