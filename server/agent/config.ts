const defaultModel = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4.1";

export const MODELS = {
  router: defaultModel,
  dataAnalyst: defaultModel,
  responseGenerator: defaultModel,
  summarize: defaultModel,
  issueRanker: defaultModel,
} as const;

export interface ModelPreset {
  label: string;
  analyst: string;
  responseGen: string;
  description: string;
  isDefault?: boolean;
}

export const MODEL_PRESETS: Record<string, ModelPreset> = {
  "gpt52":     { label: "GPT-5.2",      analyst: "gpt-5.2",      responseGen: "gpt-5.2",      description: "Most capable — best for complex analysis" },
  "standard":  { label: "GPT-4.1",      analyst: defaultModel,    responseGen: defaultModel,    description: "Reliable and fast", isDefault: true },
};

export const DEFAULT_MODEL_PRESET = "standard";

export function getModelPreset(key: string): ModelPreset {
  return MODEL_PRESETS[key] || MODEL_PRESETS[DEFAULT_MODEL_PRESET];
}

export const AGENT_CONFIG = {
  maxAnalystIterations: 8,
  maxSqlRows: 500,
  recursionLimit: 75,
  schemaContextMaxTokens: 12000,
  pipelineTimeoutMs: 300_000,
} as const;

export const ROUTER_ACTIONS = {
  ANALYZE_DATA: "analyze_data",
  RESPOND_DIRECTLY: "respond_directly",
  ASK_CLARIFICATION: "ask_clarification",
} as const;
