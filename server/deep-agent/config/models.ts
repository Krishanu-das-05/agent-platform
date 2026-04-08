import { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";

type ModelRole = "supervisor" | "subagent" | "summarizer";

export type ReasoningEffort = "low" | "medium" | "high";

type SubagentName = "kpi" | "downtime" | "screwing";

function wrapModelNonStrict<T extends ChatOpenAI>(model: T): T {
  const originalBindTools = model.bindTools.bind(model);
  model.bindTools = (tools: unknown[], kwargs?: Record<string, unknown>) => {
    const cleaned = { ...kwargs };
    delete cleaned.strict;
    return originalBindTools(tools as any[], cleaned as any);
  };
  return model;
}

const MODEL_MAX_CONCURRENCY = parseInt(process.env.DEEP_MODEL_MAX_CONCURRENCY || "2", 10);

const SUBAGENT_MODEL_ENV_MAP: Record<SubagentName, string> = {
  kpi: "DEEP_SUBAGENT_KPI_MODEL",
  downtime: "DEEP_SUBAGENT_DOWNTIME_MODEL",
  screwing: "DEEP_SUBAGENT_SCREWING_MODEL",
};

function isReasoningModel(model: string): boolean {
  if (/^o\d/.test(model)) return true;
  if (model.startsWith("gpt-5") && !model.startsWith("gpt-5-chat")) return true;
  return false;
}

interface ModelRoleConfig {
  model: string;
  fallbacks: string[];
}

export const MODEL_CONFIG: Record<ModelRole, ModelRoleConfig> = {
  supervisor: {
    model: process.env.DEEP_AGENT_MODEL || "gpt-5.2",
    fallbacks: (process.env.DEEP_SUPERVISOR_FALLBACK_MODELS || process.env.DEEP_FALLBACK_MODELS || "")
      ? (process.env.DEEP_SUPERVISOR_FALLBACK_MODELS || process.env.DEEP_FALLBACK_MODELS || "")
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean)
      : ["gpt-4.1"],
  },
  subagent: {
    model: process.env.DEEP_SUBAGENT_MODEL || "gpt-5.2",
    fallbacks: (process.env.DEEP_SUBAGENT_FALLBACK_MODELS || process.env.DEEP_FALLBACK_MODELS || "")
      ? (process.env.DEEP_SUBAGENT_FALLBACK_MODELS || process.env.DEEP_FALLBACK_MODELS || "")
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean)
      : ["gpt-4.1"],
  },
  summarizer: {
    model: process.env.DEEP_SUMMARIZER_MODEL || "gpt-4.1-mini",
    fallbacks: ["gpt-4.1-mini"],
  },
};

export function getSubagentModel(subagentName: SubagentName): string {
  const envKey = SUBAGENT_MODEL_ENV_MAP[subagentName];
  return process.env[envKey] || process.env.DEEP_SUBAGENT_MODEL || process.env.DEEP_AGENT_MODEL || "gpt-4.1";
}

function detectProvider(): "openai" | "azure_openai" {
  const explicit = process.env.LLM_PROVIDER?.trim();
  if (explicit === "azure_openai") return "azure_openai";
  if (explicit === "openai") return "openai";
  if (process.env.AZURE_OPENAI_ENDPOINT || process.env.AZURE_OPENAI_API_INSTANCE_NAME) {
    return "azure_openai";
  }
  return "openai";
}

export function createModelWithFallbacks(
  role: ModelRole,
  options?: { reasoningEffort?: ReasoningEffort; modelOverride?: string }
): ChatOpenAI | AzureChatOpenAI {
  const primary = createModel(role, options);
  const roleConfig = MODEL_CONFIG[role];

  const primaryName = (primary as any).model || (primary as any).azureOpenAIApiDeploymentName || "unknown";
  console.log(
    `[deep-agent] Model ${role}: primary=${primaryName}, ` +
    `configuredFallbacks=[${roleConfig.fallbacks.join(", ")}], ` +
    `maxRetries=3, maxConcurrency=${MODEL_MAX_CONCURRENCY}`
  );

  // Note: .withFallbacks() returns RunnableWithFallbacks which lacks bindTools(),
  // breaking LangChain agent tool binding. Resilience is handled by maxRetries=3
  // on each model instance (automatic retry with exponential backoff on 429/500/503).
  // getFallbackModels() is kept for future use when LangChain supports fallback
  // models with tool binding.
  return primary;
}

export function createModel(
  role: ModelRole,
  options?: { reasoningEffort?: ReasoningEffort; modelOverride?: string }
): ChatOpenAI | AzureChatOpenAI {
  console.log(`[deep-agent] ENV CHECK: DEEP_AZURE_OPENAI_ENDPOINT=${process.env.DEEP_AZURE_OPENAI_ENDPOINT ? 'SET' : 'UNSET'}, DEEP_AZURE_OPENAI_API_KEY=${process.env.DEEP_AZURE_OPENAI_API_KEY ? 'SET' : 'UNSET'}, DEEP_AGENT_MODEL=${process.env.DEEP_AGENT_MODEL || '(unset)'}`);
  const roleConfig = MODEL_CONFIG[role];
  const modelName = options?.modelOverride || roleConfig.model;
  const effort = options?.reasoningEffort || "medium";
  const provider = detectProvider();

  if (provider === "azure_openai") {
    const deepEndpoint = process.env.DEEP_AZURE_OPENAI_ENDPOINT?.replace(/\/+$/, "");
    const deepApiKey = process.env.DEEP_AZURE_OPENAI_API_KEY;

    if (deepEndpoint && deepApiKey) {
      const model = new ChatOpenAI({
        model: modelName,
        configuration: {
          baseURL: `${deepEndpoint}/openai/v1/`,
          apiKey: deepApiKey,
        },
        maxRetries: 3,
        maxConcurrency: MODEL_MAX_CONCURRENCY,
        ...(isReasoningModel(modelName)
          ? { reasoning: { effort, summary: "auto" } }
          : { temperature: 0 }),
      });
      console.log(`[deep-agent] Azure v1 model created: endpoint=${deepEndpoint}, model=${modelName}, role=${role}, isReasoning=${isReasoningModel(modelName)}`);
      return wrapModelNonStrict(model);
    }

    const endpoint =
      process.env.AZURE_OPENAI_ENDPOINT?.replace(/\/+$/, "") ||
      (process.env.AZURE_OPENAI_API_INSTANCE_NAME
        ? `https://${process.env.AZURE_OPENAI_API_INSTANCE_NAME}.openai.azure.com`
        : "");
    const apiKey = process.env.AZURE_OPENAI_API_KEY || "";
    const apiVersion = process.env.AZURE_OPENAI_API_VERSION || "2024-12-01-preview";
    const deploymentEnvMap: Record<ModelRole, string> = {
      supervisor: "AZURE_OPENAI_SUPERVISOR_DEPLOYMENT",
      subagent: "AZURE_OPENAI_SUBAGENT_DEPLOYMENT",
      summarizer: "AZURE_OPENAI_SUMMARIZER_DEPLOYMENT",
    };
    const deployment = options?.modelOverride
      ? modelName
      : (process.env[deploymentEnvMap[role]] ||
         process.env.AZURE_OPENAI_DEPLOYMENT ||
         modelName);

    const azureModel = new AzureChatOpenAI({
      azureOpenAIEndpoint: endpoint,
      azureOpenAIApiKey: apiKey,
      azureOpenAIApiVersion: apiVersion,
      azureOpenAIApiDeploymentName: deployment,
      model: deployment,
      maxRetries: 3,
      maxConcurrency: MODEL_MAX_CONCURRENCY,
      ...(isReasoningModel(deployment)
        ? { reasoning: { effort, summary: "auto" } }
        : { temperature: 0 }),
    });
    console.log(`[deep-agent] Azure deployment model created: endpoint=${endpoint}, deployment=${deployment}, apiVersion=${apiVersion}, hasKey=${!!apiKey}, keyPrefix=${apiKey.substring(0,4)}`);
    return wrapModelNonStrict(azureModel);
  }

  const model = new ChatOpenAI({
    model: modelName,
    configuration: {
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || "",
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || undefined,
    },
    maxRetries: 3,
    maxConcurrency: MODEL_MAX_CONCURRENCY,
    ...(isReasoningModel(modelName)
      ? { reasoning: { effort, summary: "auto" } }
      : { temperature: 0 }),
  });
  return wrapModelNonStrict(model);
}

export function getFallbackModels(
  role: ModelRole,
  reasoningEffort?: ReasoningEffort
): (ChatOpenAI | AzureChatOpenAI)[] {
  const roleConfig = MODEL_CONFIG[role];
  const effort = reasoningEffort || "medium";
  const provider = detectProvider();

  return roleConfig.fallbacks.map((fallbackModel) => {
    if (provider === "azure_openai") {
      const deepEndpoint = process.env.DEEP_AZURE_OPENAI_ENDPOINT?.replace(/\/+$/, "");
      const deepApiKey = process.env.DEEP_AZURE_OPENAI_API_KEY;

      if (deepEndpoint && deepApiKey) {
        return wrapModelNonStrict(new ChatOpenAI({
          model: fallbackModel,
          configuration: {
            baseURL: `${deepEndpoint}/openai/v1/`,
            apiKey: deepApiKey,
          },
          maxRetries: 3,
          maxConcurrency: MODEL_MAX_CONCURRENCY,
          ...(isReasoningModel(fallbackModel)
            ? { reasoning: { effort, summary: "auto" } }
            : { temperature: 0 }),
        }));
      }

      const endpoint =
        process.env.AZURE_OPENAI_ENDPOINT?.replace(/\/+$/, "") ||
        (process.env.AZURE_OPENAI_API_INSTANCE_NAME
          ? `https://${process.env.AZURE_OPENAI_API_INSTANCE_NAME}.openai.azure.com`
          : "");

      return wrapModelNonStrict(new AzureChatOpenAI({
        azureOpenAIEndpoint: endpoint,
        azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY || "",
        azureOpenAIApiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-12-01-preview",
        azureOpenAIApiDeploymentName: fallbackModel,
        model: fallbackModel,
        maxRetries: 3,
        maxConcurrency: MODEL_MAX_CONCURRENCY,
        ...(isReasoningModel(fallbackModel)
          ? { reasoning: { effort, summary: "auto" } }
          : { temperature: 0 }),
      }));
    }

    return wrapModelNonStrict(new ChatOpenAI({
      model: fallbackModel,
      configuration: {
        apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || "",
        baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || undefined,
      },
      maxRetries: 3,
      maxConcurrency: MODEL_MAX_CONCURRENCY,
      ...(isReasoningModel(fallbackModel)
        ? { reasoning: { effort, summary: "auto" } }
        : { temperature: 0 }),
    }));
  });
}
