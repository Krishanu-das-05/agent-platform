import * as path from "path";
import { fileURLToPath } from "url";
import type {
  DomainConfig,
  DomainToolDefinition,
  DomainToolResult,
  PersonaConfig,
  SpecialistConfig,
  TierMapEntry,
} from "../../platform/types/domain-config";
import type { ConnectorDefinition } from "../../platform/connectors/types";
import { connectorRegistry } from "../../platform/connectors/index";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------------------------------------------------------------------
// Static Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_DATA: Record<string, unknown[]> = {
  metrics: [
    { id: 1, name: "throughput", value: 87.4, unit: "%", timestamp: "2025-01-15T08:00:00Z" },
    { id: 2, name: "error_rate", value: 2.1, unit: "%", timestamp: "2025-01-15T08:00:00Z" },
    { id: 3, name: "latency", value: 142, unit: "ms", timestamp: "2025-01-15T08:00:00Z" },
    { id: 4, name: "throughput", value: 91.2, unit: "%", timestamp: "2025-01-15T12:00:00Z" },
    { id: 5, name: "error_rate", value: 1.8, unit: "%", timestamp: "2025-01-15T12:00:00Z" },
    { id: 6, name: "latency", value: 128, unit: "ms", timestamp: "2025-01-15T12:00:00Z" },
  ],
  events: [
    { id: 1, type: "alert", severity: "high", message: "High error rate detected", source: "api-gateway", timestamp: "2025-01-15T09:30:00Z", resolved: false },
    { id: 2, type: "alert", severity: "medium", message: "Latency spike on /users endpoint", source: "user-service", timestamp: "2025-01-15T10:15:00Z", resolved: true },
    { id: 3, type: "incident", severity: "low", message: "Disk usage above 80%", source: "storage-node-3", timestamp: "2025-01-15T11:00:00Z", resolved: false },
    { id: 4, type: "deployment", severity: "info", message: "Deployed v2.3.1 to production", source: "ci-pipeline", timestamp: "2025-01-15T14:00:00Z", resolved: true },
  ],
  quality: [
    { id: 1, check: "response_format", passed: true, score: 0.98, category: "api", timestamp: "2025-01-15T08:00:00Z" },
    { id: 2, check: "data_integrity", passed: true, score: 0.95, category: "database", timestamp: "2025-01-15T08:00:00Z" },
    { id: 3, check: "response_format", passed: false, score: 0.72, category: "api", timestamp: "2025-01-15T12:00:00Z" },
    { id: 4, check: "schema_validation", passed: true, score: 0.99, category: "api", timestamp: "2025-01-15T12:00:00Z" },
    { id: 5, check: "data_integrity", passed: false, score: 0.61, category: "database", timestamp: "2025-01-15T16:00:00Z" },
  ],
};

// ---------------------------------------------------------------------------
// Connector
// ---------------------------------------------------------------------------

const EXAMPLE_CONNECTOR: ConnectorDefinition = {
  id: "example_db",
  type: "static",
  name: "Example Data Source",
  description: "Sample metrics, events, and quality data for demonstration",
  config: {
    type: "static",
    data: SAMPLE_DATA,
  },
};

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

async function executeStaticQuery(tableName: string): Promise<DomainToolResult> {
  const startTime = Date.now();
  try {
    const result = await connectorRegistry.execute({
      connectorId: "example_db",
      query: tableName,
    });
    return {
      success: true,
      type: "sql_result",
      data: JSON.stringify({ rows: result.rows, rowCount: result.rowCount, truncated: result.truncated }),
      rowCount: result.rowCount,
      durationMs: Date.now() - startTime,
    };
  } catch (err) {
    return {
      success: false,
      type: "error",
      data: null,
      durationMs: Date.now() - startTime,
      error: err instanceof Error ? err.message : "Query failed",
    };
  }
}

const TOOL_DEFINITIONS: DomainToolDefinition[] = [
  {
    name: "query_metrics",
    description: "Query system metrics (throughput, error_rate, latency). Returns timestamped metric values.",
    inputSchema: {
      type: "object",
      properties: {
        metric_name: { type: "string", description: "Filter by metric name (throughput, error_rate, latency) or leave empty for all" },
      },
      required: [],
    },
    tier: 0,
    domain: "metrics",
    allowedAgents: ["metrics_specialist", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery("metrics");
      if (result.success && input.metric_name) {
        const parsed = JSON.parse(result.data as string);
        parsed.rows = parsed.rows.filter((r: Record<string, unknown>) => r.name === input.metric_name);
        parsed.rowCount = parsed.rows.length;
        result.data = JSON.stringify(parsed);
        result.rowCount = parsed.rowCount;
      }
      return result;
    },
  },
  {
    name: "query_events",
    description: "Query system events (alerts, incidents, deployments). Returns event log with severity and resolution status.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", description: "Filter by event type (alert, incident, deployment)" },
        severity: { type: "string", description: "Filter by severity (high, medium, low, info)" },
      },
      required: [],
    },
    tier: 0,
    domain: "events",
    allowedAgents: ["events_specialist", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery("events");
      if (result.success) {
        const parsed = JSON.parse(result.data as string);
        let rows = parsed.rows;
        if (input.type) rows = rows.filter((r: Record<string, unknown>) => r.type === input.type);
        if (input.severity) rows = rows.filter((r: Record<string, unknown>) => r.severity === input.severity);
        parsed.rows = rows;
        parsed.rowCount = rows.length;
        result.data = JSON.stringify(parsed);
        result.rowCount = parsed.rowCount;
      }
      return result;
    },
  },
  {
    name: "query_quality",
    description: "Query quality check results. Returns pass/fail status and scores by category.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Filter by category (api, database)" },
        passed: { type: "boolean", description: "Filter by pass/fail status" },
      },
      required: [],
    },
    tier: 0,
    domain: "quality",
    allowedAgents: ["quality_specialist", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery("quality");
      if (result.success) {
        const parsed = JSON.parse(result.data as string);
        let rows = parsed.rows;
        if (input.category) rows = rows.filter((r: Record<string, unknown>) => r.category === input.category);
        if (input.passed !== undefined) rows = rows.filter((r: Record<string, unknown>) => r.passed === input.passed);
        parsed.rows = rows;
        parsed.rowCount = rows.length;
        result.data = JSON.stringify(parsed);
        result.rowCount = parsed.rowCount;
      }
      return result;
    },
  },
];

// ---------------------------------------------------------------------------
// Specialists
// ---------------------------------------------------------------------------

const SPECIALIST_CONFIGS: Record<string, SpecialistConfig> = {
  metrics_specialist: {
    specialization: "metrics_specialist",
    label: "Metrics Specialist",
    systemPromptPreamble:
      "You are a Metrics Specialist.\n" +
      "You analyze system performance metrics (throughput, error rate, latency) using query_metrics.\n\n" +
      "Flag any metric outside normal bounds: throughput < 85%, error_rate > 3%, latency > 200ms.",
    domainRules:
      "Focus on: trends over time, anomalies, threshold breaches.\n" +
      "Always provide context by comparing current values to expected ranges.",
    allowedTools: ["query_metrics"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
  events_specialist: {
    specialization: "events_specialist",
    label: "Events Specialist",
    systemPromptPreamble:
      "You are an Events Specialist.\n" +
      "You analyze system events (alerts, incidents, deployments) using query_events.\n\n" +
      "Prioritize unresolved high-severity events. Correlate events to identify patterns.",
    domainRules:
      "Focus on: unresolved alerts, event frequency, correlation between deployments and incidents.\n" +
      "Always include: count of unresolved events, highest severity items, recent activity.",
    allowedTools: ["query_events"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
  quality_specialist: {
    specialization: "quality_specialist",
    label: "Quality Specialist",
    systemPromptPreamble:
      "You are a Quality Specialist.\n" +
      "You analyze quality check results using query_quality.\n\n" +
      "Flag any checks with scores below 0.8 or categories with declining pass rates.",
    domainRules:
      "Focus on: pass rates by category, score trends, failing checks.\n" +
      "Always include: overall pass rate, worst-performing checks, category breakdown.",
    allowedTools: ["query_quality"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
};

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

type ExamplePersonaType = "operator" | "admin";

const VALID_PERSONAS: string[] = ["operator", "admin"];
const DEFAULT_PERSONA = "operator";

const PERSONA_CONFIGS: Record<string, PersonaConfig> = {
  operator: {
    type: "operator",
    label: "Operator",
    defaultView: "chat",
    defaultTimeRange: "today",
    visibleMetrics: ["throughput", "error_rate", "events"],
    alertThresholds: { error_rate: 3.0, latency: 200 },
    inboxFilters: ["alerts"],
    accentColor: "blue",
    tier1AutoApprove: false,
    dashboardWidgets: ["metrics_summary", "active_alerts"],
  },
  admin: {
    type: "admin",
    label: "Administrator",
    defaultView: "mission-control",
    defaultTimeRange: "week",
    visibleMetrics: ["throughput", "error_rate", "quality", "events"],
    alertThresholds: { error_rate: 5.0, latency: 300 },
    inboxFilters: ["all"],
    accentColor: "green",
    tier1AutoApprove: true,
    dashboardWidgets: ["metrics_summary", "event_timeline", "quality_overview"],
  },
};

// ---------------------------------------------------------------------------
// Tier Map
// ---------------------------------------------------------------------------

const TIER_MAP_ENTRIES: TierMapEntry[] = [
  { toolName: "query_metrics", tier: 0 },
  { toolName: "query_events", tier: 0 },
  { toolName: "query_quality", tier: 0 },
  { toolName: "delegate", tier: 0 },
  { toolName: "delegate_parallel", tier: 0 },
  { toolName: "generate_report", tier: 1 },
  { toolName: "send_notification", tier: 2 },
];

// ---------------------------------------------------------------------------
// Agent Classifier
// ---------------------------------------------------------------------------

function classifyAgent(objective: string): string {
  const lower = objective.toLowerCase();

  if (lower.includes("investigate") || lower.includes("why") || lower.includes("root cause")) {
    return "orchestrator";
  }
  if (lower.includes("metric") || lower.includes("throughput") || lower.includes("latency") || lower.includes("error rate")) {
    return "metrics_specialist";
  }
  if (lower.includes("event") || lower.includes("alert") || lower.includes("incident") || lower.includes("deploy")) {
    return "events_specialist";
  }
  if (lower.includes("quality") || lower.includes("check") || lower.includes("score") || lower.includes("pass")) {
    return "quality_specialist";
  }
  return "orchestrator";
}

// ---------------------------------------------------------------------------
// Domain Config Export
// ---------------------------------------------------------------------------

export const exampleDomainConfig: DomainConfig = {
  name: "example",
  dataSources: [],
  connectors: [EXAMPLE_CONNECTOR],
  toolDefinitions: TOOL_DEFINITIONS,
  specialistConfigs: SPECIALIST_CONFIGS,
  personaConfigs: PERSONA_CONFIGS,
  validPersonas: VALID_PERSONAS,
  defaultPersona: DEFAULT_PERSONA,
  tierMap: TIER_MAP_ENTRIES,
  agentClassifier: classifyAgent,
  skillsDirectory: path.join(__dirname, "skills"),
  verticalName: "Example",
  verticalDescription: "Example Domain — System Monitoring & Quality",
  entityLabel: "Service",
  entityIdColumn: "service_id",
};
