import { createModelWithFallbacks, getSubagentModel } from "../config/models";
import type { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { SUBAGENT_REGISTRY, buildSubagentPrompt } from "../registry";

export interface SubAgentDefinition {
  name: string;
  description: string;
  systemPrompt: string;
  tools: unknown[];
  model: ChatOpenAI | AzureChatOpenAI;
}

export function buildSubagentDefinitions(): SubAgentDefinition[] {
  return SUBAGENT_REGISTRY.map((entry) => ({
    name: entry.name,
    description: entry.description,
    systemPrompt: buildSubagentPrompt(entry),
    tools: entry.tools,
    model: createModelWithFallbacks("subagent", {
      modelOverride: getSubagentModel(entry.modelKey),
      reasoningEffort: entry.reasoningEffort,
    }),
  }));
}