import { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { getConfig } from "../config";

interface CreateModelOptions {
  modelName: string;
  maxTokens?: number;
}

export function createModel({ modelName, maxTokens }: CreateModelOptions): ChatOpenAI | AzureChatOpenAI {
  const config = getConfig();

  if (config.aiProvider === "azure") {
    const { endpoint, apiKey, apiVersion } = config.azure;
    return new AzureChatOpenAI({
      azureOpenAIEndpoint: endpoint,
      azureOpenAIApiKey: apiKey,
      azureOpenAIApiDeploymentName: modelName,
      azureOpenAIApiVersion: apiVersion,
      ...(maxTokens ? { maxTokens } : {}),
    });
  }

  const { openai } = config;
  return new ChatOpenAI({
    modelName,
    ...(maxTokens ? { maxTokens } : {}),
    configuration: {
      baseURL: openai.baseUrl,
      apiKey: openai.apiKey,
    },
  });
}
