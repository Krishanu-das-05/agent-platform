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
      "You analyze data from `kpi_shift_indicators` using execute_kpi_sql.",
    domainRules: kpiDomainRules,
    allowedTools: ["execute_kpi_sql"],
    maxIterations: 8,
    timeoutMs: 120_000,
  },
  downtime_analyst: {
    specialization: "downtime_analyst",
    label: "Downtime Analyst",
    systemPromptPreamble:
      "You are a Downtime specialist for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze data from `downtime_events` using execute_downtime_sql.",
    domainRules: downtimeDomainRules,
    allowedTools: ["execute_downtime_sql"],
    maxIterations: 8,
    timeoutMs: 120_000,
  },
  mrs_analyst: {
    specialization: "mrs_analyst",
    label: "MRS Analyst",
    systemPromptPreamble:
      "You are an MRS (Manufacturing Reference System) analyst for Mercedes-Benz production lines in Hall 46.\n" +
      "You analyze data from `orders_data`, `faults_data`, and `screw_measurements` using execute_mrs_sql and lookup_fault_code.",
    domainRules: mrsDomainRules,
    allowedTools: ["execute_mrs_sql", "lookup_fault_code"],
    maxIterations: 8,
    timeoutMs: 120_000,
  },
  quality_analyst: {
    specialization: "quality_analyst",
    label: "Quality Analyst",
    systemPromptPreamble:
      "You are a Quality Analyst for Mercedes-Benz production lines in Hall 46.\n" +
      "You correlate data across MRS tables and downtime events to identify quality patterns.\n" +
      "You analyze `orders_data`, `faults_data`, `screw_measurements` using execute_mrs_sql and lookup_fault_code.",
    domainRules: mrsDomainRules,
    allowedTools: ["execute_mrs_sql", "lookup_fault_code"],
    maxIterations: 8,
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
