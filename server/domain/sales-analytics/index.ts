import * as path from "path";
import { fileURLToPath } from "url";
import type { DomainConfig, DomainToolDefinition, DomainToolResult, PersonaConfig, SpecialistConfig, TierMapEntry } from "../../platform/types/domain-config";
import type { ConnectorDefinition } from "../../platform/connectors/types";
import { connectorRegistry } from "../../platform/connectors/index";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------------------------------------------------------------------
// Static Data — Sales Analytics Demo
// ---------------------------------------------------------------------------

const SALES_DATA: Record<string, unknown[]> = {
  revenue_monthly: [
    { month: '2025-01', revenue: 485000, target: 500000, region: 'APAC' },
    { month: '2025-01', revenue: 612000, target: 580000, region: 'EMEA' },
    { month: '2025-01', revenue: 398000, target: 420000, region: 'AMER' },
    { month: '2025-02', revenue: 521000, target: 500000, region: 'APAC' },
    { month: '2025-02', revenue: 589000, target: 580000, region: 'EMEA' },
    { month: '2025-02', revenue: 445000, target: 420000, region: 'AMER' },
    { month: '2025-03', revenue: 467000, target: 520000, region: 'APAC' },
    { month: '2025-03', revenue: 634000, target: 600000, region: 'EMEA' },
    { month: '2025-03', revenue: 412000, target: 440000, region: 'AMER' },
  ],
  pipeline: [
    { deal_id: 'D001', account: 'Acme Corp', stage: 'Proposal', value: 85000, rep: 'Alice', close_date: '2025-04-30' },
    { deal_id: 'D002', account: 'Globex', stage: 'Negotiation', value: 142000, rep: 'Bob', close_date: '2025-04-15' },
    { deal_id: 'D003', account: 'Initech', stage: 'Discovery', value: 67000, rep: 'Alice', close_date: '2025-05-31' },
    { deal_id: 'D004', account: 'Umbrella', stage: 'Closed Won', value: 198000, rep: 'Carol', close_date: '2025-03-31' },
    { deal_id: 'D005', account: 'Waystar', stage: 'Proposal', value: 95000, rep: 'Bob', close_date: '2025-05-15' },
  ],
  team_performance: [
    { rep: 'Alice', quota: 300000, achieved: 271000, deals_closed: 4, avg_deal_size: 67750 },
    { rep: 'Bob', quota: 350000, achieved: 387000, deals_closed: 6, avg_deal_size: 64500 },
    { rep: 'Carol', quota: 280000, achieved: 198000, deals_closed: 2, avg_deal_size: 99000 },
  ],
};

// ---------------------------------------------------------------------------
// Connector
// ---------------------------------------------------------------------------

const SALES_CONNECTOR: ConnectorDefinition = {
  id: 'sales_db',
  type: 'static',
  name: 'Sales Analytics Database',
  description: 'Revenue, pipeline, and team performance data',
  config: {
    type: 'static',
    data: SALES_DATA,
  },
};

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

async function executeStaticQuery(tableName: string, connectorId: string): Promise<DomainToolResult> {
  const startTime = Date.now();
  try {
    const result = await connectorRegistry.execute({
      connectorId,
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
    name: "query_revenue",
    description: "Query monthly revenue data by region and period. Returns revenue vs target for APAC, EMEA, and AMER regions.",
    inputSchema: {
      type: "object",
      properties: {
        region: { type: "string", description: "Filter by region (APAC, EMEA, AMER) or leave empty for all" },
      },
      required: [],
    },
    tier: 0,
    domain: "revenue",
    allowedAgents: ["revenue_analyst", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery('revenue_monthly', 'sales_db');
      if (result.success && input.region) {
        const parsed = JSON.parse(result.data as string);
        parsed.rows = parsed.rows.filter((r: Record<string, unknown>) => r.region === input.region);
        parsed.rowCount = parsed.rows.length;
        result.data = JSON.stringify(parsed);
        result.rowCount = parsed.rowCount;
      }
      return result;
    },
  },
  {
    name: "query_pipeline",
    description: "Query sales pipeline deals by stage, rep, or value. Returns active deals with account, stage, value, and close date.",
    inputSchema: {
      type: "object",
      properties: {
        stage: { type: "string", description: "Filter by stage (Discovery, Proposal, Negotiation, Closed Won)" },
        rep: { type: "string", description: "Filter by rep name" },
      },
      required: [],
    },
    tier: 0,
    domain: "pipeline",
    allowedAgents: ["pipeline_analyst", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery('pipeline', 'sales_db');
      if (result.success) {
        const parsed = JSON.parse(result.data as string);
        let rows = parsed.rows;
        if (input.stage) rows = rows.filter((r: Record<string, unknown>) => r.stage === input.stage);
        if (input.rep) rows = rows.filter((r: Record<string, unknown>) => r.rep === input.rep);
        parsed.rows = rows;
        parsed.rowCount = rows.length;
        result.data = JSON.stringify(parsed);
        result.rowCount = parsed.rowCount;
      }
      return result;
    },
  },
  {
    name: "query_team",
    description: "Query sales rep performance vs quota. Returns quota, achieved revenue, deals closed, and average deal size per rep.",
    inputSchema: {
      type: "object",
      properties: {
        rep: { type: "string", description: "Filter by rep name or leave empty for all" },
      },
      required: [],
    },
    tier: 0,
    domain: "team",
    allowedAgents: ["pipeline_analyst", "orchestrator"],
    execute: async (input) => {
      const result = await executeStaticQuery('team_performance', 'sales_db');
      if (result.success && input.rep) {
        const parsed = JSON.parse(result.data as string);
        parsed.rows = parsed.rows.filter((r: Record<string, unknown>) => r.rep === input.rep);
        parsed.rowCount = parsed.rows.length;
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
  revenue_analyst: {
    specialization: "revenue_analyst",
    label: "Revenue Analyst",
    systemPromptPreamble:
      "You are a Revenue Analyst for a B2B sales organization.\n" +
      "You analyze monthly revenue data across regions (APAC, EMEA, AMER) using query_revenue.",
    domainRules:
      "Focus on: target attainment %, regional trends, month-over-month growth, seasonal patterns.\n" +
      "Always calculate attainment as (revenue / target * 100)%.\n" +
      "Flag any region below 90% attainment as underperforming.",
    allowedTools: ["query_revenue"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
  pipeline_analyst: {
    specialization: "pipeline_analyst",
    label: "Pipeline Analyst",
    systemPromptPreamble:
      "You are a Pipeline & Performance Analyst for a B2B sales organization.\n" +
      "You analyze pipeline deals and rep performance using query_pipeline and query_team.",
    domainRules:
      "Focus on: pipeline coverage ratio (3x quota = healthy), stage distribution, deal velocity.\n" +
      "Flag deals past expected close date as at-risk.\n" +
      "Compare rep performance to quota and identify top/bottom performers.",
    allowedTools: ["query_pipeline", "query_team"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
};

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

type SalesPersonaType = "sales_director" | "account_executive" | "sales_ops";

const VALID_PERSONAS: string[] = ["sales_director", "account_executive", "sales_ops"];
const DEFAULT_PERSONA = "sales_director";

const PERSONA_CONFIGS: Record<string, PersonaConfig> = {
  sales_director: {
    type: "sales_director",
    label: "Sales Director",
    defaultView: "insights",
    defaultTimeRange: "quarter",
    visibleMetrics: ["revenue", "pipeline", "team_performance"],
    alertThresholds: { attainment: 0.9, pipeline_coverage: 3.0 },
    inboxFilters: ["all"],
    accentColor: "blue",
    tier1AutoApprove: true,
    dashboardWidgets: ["revenue_trend", "pipeline_summary", "team_leaderboard"],
  },
  account_executive: {
    type: "account_executive",
    label: "Account Executive",
    defaultView: "calendar",
    defaultTimeRange: "month",
    visibleMetrics: ["pipeline", "deals"],
    alertThresholds: { deal_at_risk: 7, quota_gap: 0.8 },
    inboxFilters: ["deals", "alerts"],
    accentColor: "green",
    tier1AutoApprove: false,
    dashboardWidgets: ["my_pipeline", "deal_timeline", "quota_progress"],
  },
  sales_ops: {
    type: "sales_ops",
    label: "Sales Operations",
    defaultView: "insights",
    defaultTimeRange: "quarter",
    visibleMetrics: ["revenue", "pipeline", "team_performance"],
    alertThresholds: { forecast_variance: 0.1, data_quality: 0.95 },
    inboxFilters: ["all"],
    accentColor: "amber",
    tier1AutoApprove: false,
    dashboardWidgets: ["forecast_accuracy", "pipeline_health", "process_metrics"],
  },
};

// ---------------------------------------------------------------------------
// Tier Map
// ---------------------------------------------------------------------------

const TIER_MAP_ENTRIES: TierMapEntry[] = [
  { toolName: "query_revenue", tier: 0 },
  { toolName: "query_pipeline", tier: 0 },
  { toolName: "query_team", tier: 0 },
  { toolName: "delegate", tier: 0 },
  { toolName: "delegate_parallel", tier: 0 },
];

// ---------------------------------------------------------------------------
// Agent Classifier
// ---------------------------------------------------------------------------

function classifyAgent(objective: string): string {
  const lower = objective.toLowerCase();
  if (lower.includes("revenue") || lower.includes("target") || lower.includes("attainment") || lower.includes("region")) {
    return "revenue_analyst";
  }
  if (lower.includes("pipeline") || lower.includes("deal") || lower.includes("quota") || lower.includes("rep") || lower.includes("performance")) {
    return "pipeline_analyst";
  }
  return "orchestrator";
}

// ---------------------------------------------------------------------------
// Domain Config Export
// ---------------------------------------------------------------------------

export const salesAnalyticsConfig: DomainConfig = {
  name: "sales-analytics",
  dataSources: [],
  connectors: [SALES_CONNECTOR],
  toolDefinitions: TOOL_DEFINITIONS,
  specialistConfigs: SPECIALIST_CONFIGS,
  personaConfigs: PERSONA_CONFIGS,
  validPersonas: VALID_PERSONAS,
  defaultPersona: DEFAULT_PERSONA,
  tierMap: TIER_MAP_ENTRIES,
  agentClassifier: classifyAgent,
  skillsDirectory: path.join(__dirname, "skills"),
  verticalName: "Sales Analytics",
  verticalDescription: "Revenue, pipeline, and team performance intelligence",
  entityLabel: "Account",
  entityIdColumn: "account_id",
};
