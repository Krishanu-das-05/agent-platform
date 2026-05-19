import { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { getConfig } from "../config";

export type ModelRole = "supervisor" | "subagent" | "reasoning" | "compose";

interface ModelOptions {
  modelOverride?: string;
  temperature?: number;
  maxTokens?: number;
}

export function createModelWithFallbacks(
  role: ModelRole,
  options: ModelOptions = {}
): ChatOpenAI | AzureChatOpenAI {
  const config = getConfig();
  const temperature = options.temperature ?? (role === "reasoning" ? 0.1 : 0.3);
  const maxTokens = options.maxTokens ?? (role === "compose" ? 4096 : 2048);

  if (config.aiProvider === "azure") {
    return new AzureChatOpenAI({
      azureOpenAIApiKey: config.azure.apiKey,
      azureOpenAIApiInstanceName: extractInstanceName(config.azure.endpoint),
      azureOpenAIApiDeploymentName: options.modelOverride || config.azure.deployment,
      azureOpenAIApiVersion: config.azure.apiVersion,
      temperature,
      maxTokens,
    });
  }

  return new ChatOpenAI({
    openAIApiKey: config.openai.apiKey,
    modelName: options.modelOverride || "gpt-4",
    configuration: { baseURL: config.openai.baseUrl },
    temperature,
    maxTokens,
  });
}

function extractInstanceName(endpoint: string): string {
  const match = endpoint.match(/https?:\/\/([^.]+)\./);
  return match?.[1] || endpoint;
}
