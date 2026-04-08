type AiProvider = "azure" | "openai";

interface OpenAIConfig {
  baseUrl: string;
  apiKey: string;
}

interface AzureOpenAIConfig {
  endpoint: string;
  apiKey: string;
  deployment: string;
  apiVersion: string;
}

interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  aiProvider: AiProvider;
  openai: OpenAIConfig;
  azure: AzureOpenAIConfig;
  isProduction: boolean;
  isDevelopment: boolean;
  isDatabricks: boolean;
  agentDataSchema: string;
}

function requiredEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${key}\n` +
      `  → Copy .env.example to .env and fill in your values.\n` +
      `  → See docs/SETUP.md for details.`
    );
  }
  return value;
}

function optionalEnv(key: string, fallback: string): string {
  return process.env[key]?.trim() || fallback;
}

function detectAiProvider(): AiProvider {
  if (process.env.AZURE_OPENAI_ENDPOINT) return "azure";
  return "openai";
}

let _config: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (_config) return _config;

  const hasPgHost = !!process.env.DATABRICKS_HOST;
  const provider = detectAiProvider();

  _config = {
    nodeEnv: optionalEnv("NODE_ENV", "development"),
    port: parseInt(optionalEnv("PORT", "5000"), 10),
    databaseUrl: hasPgHost ? (process.env.DATABASE_URL || "") : requiredEnv("DATABASE_URL"),
    aiProvider: provider,
    get openai(): OpenAIConfig {
      return {
        baseUrl: requiredEnv("AI_INTEGRATIONS_OPENAI_BASE_URL"),
        apiKey: requiredEnv("AI_INTEGRATIONS_OPENAI_API_KEY"),
      };
    },
    get azure(): AzureOpenAIConfig {
      return {
        endpoint: requiredEnv("AZURE_OPENAI_ENDPOINT").replace(/\/+$/, ""),
        apiKey: requiredEnv("AZURE_OPENAI_API_KEY"),
        deployment: optionalEnv("AZURE_OPENAI_DEPLOYMENT", "gpt-4.1"),
        apiVersion: optionalEnv("AZURE_OPENAI_API_VERSION", "2024-12-01-preview"),
      };
    },
    get isProduction() { return this.nodeEnv === "production"; },
    get isDevelopment() { return this.nodeEnv === "development"; },
    get isDatabricks() { return hasPgHost; },
    agentDataSchema: optionalEnv("AGENT_DATA_SCHEMA", "factorymind_hall46"),
  };

  return _config;
}

export function validateConfig(): { valid: boolean; missing: string[] } {
  const provider = detectAiProvider();

  const required: string[] = [
    ...(process.env.DATABRICKS_HOST ? [] : ["DATABASE_URL"]),
    ...(provider === "azure"
      ? ["AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY"]
      : ["AI_INTEGRATIONS_OPENAI_BASE_URL", "AI_INTEGRATIONS_OPENAI_API_KEY"]),
  ];

  const missing = required.filter((key) => !process.env[key]);
  return { valid: missing.length === 0, missing };
}

export function logConfigStatus(): void {
  const env = optionalEnv("NODE_ENV", "development");
  const provider = detectAiProvider();
  const { valid, missing } = validateConfig();

  console.log(`\n┌─── FactoryMind Configuration ───`);
  console.log(`│ Environment : ${env}`);
  console.log(`│ Port        : ${optionalEnv("PORT", "5000")}`);
  console.log(`│ Database    : ${process.env.DATABRICKS_HOST ? "Databricks auto-auth" : process.env.DATABASE_URL ? "configured" : "MISSING"}`);
  console.log(`│ Agent Schema: ${optionalEnv("AGENT_DATA_SCHEMA", "factorymind_hall46")}`);
  console.log(`│ AI Provider : ${provider}`);

  if (provider === "azure") {
    const azureEndpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim().replace(/\/+$/, "") || "";
    const azureKey = process.env.AZURE_OPENAI_API_KEY?.trim() || "";
    console.log(`│ Azure Endpt : ${azureEndpoint ? azureEndpoint.replace(/^(https?:\/\/[^/]+).*/, "$1/...") : "MISSING"}`);
    console.log(`│ Azure Key   : ${azureKey ? `${azureKey.substring(0, 4)}****${azureKey.substring(azureKey.length - 2)} (${azureKey.length} chars)` : "MISSING"}`);
    console.log(`│ Deployment  : ${optionalEnv("AZURE_OPENAI_DEPLOYMENT", "gpt-4.1")}`);
    console.log(`│ API Version : ${optionalEnv("AZURE_OPENAI_API_VERSION", "2024-12-01-preview")}`);
  } else {
    console.log(`│ OpenAI Base : ${process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ? "configured" : "MISSING"}`);
    console.log(`│ OpenAI Key  : ${process.env.AI_INTEGRATIONS_OPENAI_API_KEY ? "configured" : "MISSING"}`);
  }

  const authProvider = process.env.AUTH_PROVIDER?.trim() || (process.env.DATABRICKS_HOST ? "databricks (auto)" : process.env.WEBSITE_SITE_NAME ? "custom (auto)" : "none (local dev)");
  console.log(`│ Auth        : ${authProvider}`);

  if (valid) {
    console.log(`│ Status      : All required variables set`);
  } else {
    console.log(`│ Status      : MISSING: ${missing.join(", ")}`);
  }
  console.log(`└──────────────────────────────────\n`);
}
