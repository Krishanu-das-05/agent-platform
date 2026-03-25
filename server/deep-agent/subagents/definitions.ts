import { createModelWithFallbacks, getSubagentModel } from "../config/models";
import type { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { executeKpiSql, executeDowntimeSql, executeScrewSql } from "../tools/execute-sql";
import { lookupFaultCode } from "../tools/lookup-fault-code";
import { kpiAnalystPrompt, downtimeAnalystPrompt, screwingAgentPrompt } from "../prompts/subagent-prompts";

export interface SubAgentDefinition {
  name: string;
  description: string;
  systemPrompt: string;
  tools: unknown[];
  model: ChatOpenAI | AzureChatOpenAI;
}

export function getKpiAnalyst(): SubAgentDefinition {
  return {
    name: "kpi_analyst",
    description:
      "Analyzes production KPIs including delta, OEE, availability, and loss categories from kpi_shift_indicators",
    systemPrompt: kpiAnalystPrompt,
    tools: [executeKpiSql],
    model: createModelWithFallbacks("subagent", { modelOverride: getSubagentModel("kpi"), reasoningEffort: "low" }),
  };
}

export function getDowntimeAnalyst(): SubAgentDefinition {
  return {
    name: "downtime_analyst",
    description:
      "Analyzes downtime events including duration, classification, station impact from downtime_events",
    systemPrompt: downtimeAnalystPrompt,
    tools: [executeDowntimeSql],
    model: createModelWithFallbacks("subagent", { modelOverride: getSubagentModel("downtime"), reasoningEffort: "low" }),
  };
}

export function getScrewingAgent(): SubAgentDefinition {
  return {
    name: "screwing_agent",
    description:
      "Analyzes screw/bolt quality measurements, fault codes, NIO rates from screw_measurements",
    systemPrompt: screwingAgentPrompt,
    tools: [executeScrewSql, lookupFaultCode],
    model: createModelWithFallbacks("subagent", { modelOverride: getSubagentModel("screwing"), reasoningEffort: "medium" }),
  };
}