import { executeKpiSql, executeDowntimeSql, executeMrsSql } from "./tools/execute-sql";
import { lookupFaultCode } from "./tools/lookup-fault-code";
import { saveUserSkill } from "./tools/save-skill";
import {
  kpiDomainRules,
  downtimeDomainRules,
  mrsDomainRules,
  SHARED_SQL_RULES,
  SHARED_OUTPUT_FORMAT,
} from "./prompts/subagent-prompts";

// ---------------------------------------------------------------------------
// Registry Interface
// ---------------------------------------------------------------------------

export interface SubagentRegistryEntry {
  // --- Identity ---
  /** Internal name used in task delegation (e.g., "kpi_analyst") */
  name: string;
  /** Short key for model config env vars — generates DEEP_SUBAGENT_{KEY}_MODEL */
  modelKey: string;

  // --- LLM Config ---
  /** Full description passed to SubAgent.description */
  description: string;
  /** LangChain tool instances this agent can use */
  tools: unknown[];
  /** Default reasoning effort for model creation */
  reasoningEffort: "low" | "medium" | "high";

  // --- Prompt Building ---
  /** Optional custom role preamble. Default auto-generated from displayLabel. */
  rolePreamble?: string;
  /** Hand-written domain-specific rules (imported from prompts/subagent-prompts.ts) */
  domainRules: string;

  // --- Supervisor Prompt ---
  /** Markdown line for the supervisor's "Available specialists" section */
  supervisorDescription: string;

  // --- SQL Guardrails (keyed per-tool) ---
  /** SQL tool name(s) this agent owns */
  sqlToolNames: string[];
  /** Tables each SQL tool is allowed to query */
  toolAllowedTables: Record<string, string[]>;
  /** Forbidden columns per tool — columns from OTHER domains that trigger rejection */
  toolForbiddenColumns: Record<string, Array<{ col: string; table: string }>>;
  /** Tables that require a mandatory WHERE clause, with domain-specific filter hints */
  requireWhereClause?: Array<{ table: string; hint: string }>;

  // --- Frontend Display ---
  /** Short badge label (e.g., "KPI") */
  shortLabel: string;
  /** Full display label (e.g., "KPI Analyst") */
  displayLabel: string;
  /** Tailwind badge classes */
  colorClasses: string;
  /** Maps tool name → short table label for getToolDisplayName */
  toolDisplayLabels: Record<string, string>;

  // --- Route-level agent matching ---
  /** Partial tokens for extractAgentFromNamespace() fallback matching */
  namespaceTokens: string[];
}

// ---------------------------------------------------------------------------
// Registry Entries
// ---------------------------------------------------------------------------

export const SUBAGENT_REGISTRY: SubagentRegistryEntry[] = [
  {
    name: "kpi_analyst",
    modelKey: "kpi",
    description:
      "Analyzes production KPIs including delta, OEE, availability, and loss categories from kpi_shift_indicators",
    tools: [executeKpiSql],
    reasoningEffort: "low",
    rolePreamble: "You are a KPI specialist for Mercedes-Benz production lines in Hall 46.",
    domainRules: kpiDomainRules,
    supervisorDescription:
      "Production KPIs — delta, OEE, availability, loss categories. Queries `kpi_shift_indicators`.",
    sqlToolNames: ["execute_kpi_sql"],
    toolAllowedTables: { execute_kpi_sql: ["kpi_shift_indicators"] },
    toolForbiddenColumns: {
      execute_kpi_sql: [
        { col: "fault_code", table: "screw_measurements" },
        { col: "conclusion", table: "screw_measurements" },
        { col: "downtime_duration", table: "downtime_events" },
        { col: "downtime_type", table: "downtime_events" },
        { col: "baumuster", table: "orders_data" },
        { col: "sales_comm", table: "orders_data" },
        { col: "s_fault_type", table: "faults_data" },
        { col: "band_group", table: "faults_data" },
      ],
    },
    shortLabel: "KPI",
    displayLabel: "KPI Analyst",
    colorClasses: "bg-blue-500/15 text-blue-400 border-blue-400/30",
    toolDisplayLabels: { execute_kpi_sql: "KPI" },
    namespaceTokens: ["kpi"],
  },
  {
    name: "downtime_analyst",
    modelKey: "downtime",
    description:
      "Analyzes downtime events including duration, classification, station impact from downtime_events",
    tools: [executeDowntimeSql],
    reasoningEffort: "low",
    rolePreamble: "You are a Downtime specialist for Mercedes-Benz production lines in Hall 46.",
    domainRules: downtimeDomainRules,
    supervisorDescription:
      "Downtime investigation — duration, classification hierarchy, station impact. Queries `downtime_events`.",
    sqlToolNames: ["execute_downtime_sql"],
    toolAllowedTables: { execute_downtime_sql: ["downtime_events"] },
    toolForbiddenColumns: {
      execute_downtime_sql: [
        { col: "fault_code", table: "screw_measurements" },
        { col: "conclusion", table: "screw_measurements" },
        { col: "code_system", table: "screw_measurements" },
        { col: "torque_value", table: "screw_measurements" },
        { col: "angle_value", table: "screw_measurements" },
        { col: "measurement_date", table: "screw_measurements" },
        { col: "baumuster", table: "orders_data" },
        { col: "sales_comm", table: "orders_data" },
        { col: "s_fault_type", table: "faults_data" },
        { col: "band_group", table: "faults_data" },
      ],
    },
    requireWhereClause: [
      {
        table: "downtime_events",
        hint: "MANDATORY: Filter by production_day using MAX(production_day) anchor. Example: WITH latest AS (SELECT MAX(production_day) AS max_day FROM downtime_events) WHERE production_day >= max_day - INTERVAL '30 days'",
      },
    ],
    shortLabel: "Downtime",
    displayLabel: "Downtime Analyst",
    colorClasses: "bg-amber-500/15 text-amber-400 border-amber-400/30",
    toolDisplayLabels: { execute_downtime_sql: "Downtime" },
    namespaceTokens: ["downtime"],
  },
  {
    name: "mrs_analyst",
    modelKey: "mrs",
    description:
      "Analyzes MRS manufacturing data: production orders (carlines, vehicle config), " +
      "faults (symptom/cause/rework lifecycle), and screw/bolt quality measurements. " +
      "Can JOIN across orders_data, faults_data, and screw_measurements via production_number.",
    tools: [executeMrsSql, lookupFaultCode],
    reasoningEffort: "medium",
    rolePreamble:
      "You are an MRS (Manufacturing Reference System) analyst for Mercedes-Benz production lines in Hall 46.",
    domainRules: mrsDomainRules,
    supervisorDescription:
      "MRS manufacturing data — vehicle orders (carline, sales_comm, baumuster), " +
      "faults (symptom/cause/rework lifecycle, cost center analysis), screw/bolt quality " +
      "(NIO rates, fault codes). Can correlate across all MRS tables via production_number. " +
      "Queries `orders_data`, `faults_data`, `screw_measurements`.",
    sqlToolNames: ["execute_mrs_sql"],
    toolAllowedTables: { execute_mrs_sql: ["screw_measurements"] },
    toolForbiddenColumns: {
      execute_mrs_sql: [
        { col: "downtime_duration", table: "downtime_events" },
        { col: "downtime_type", table: "downtime_events" },
        { col: "classification_1", table: "downtime_events" },
        { col: "classification_2", table: "downtime_events" },
        { col: "classification_3", table: "downtime_events" },
        { col: "classification_4", table: "downtime_events" },
        { col: "gae_waterfall", table: "downtime_events" },
        { col: "production_station", table: "downtime_events/kpi_shift_indicators" },
        { col: "losses_technic", table: "kpi_shift_indicators" },
        { col: "losses_organization", table: "kpi_shift_indicators" },
        { col: "losses_total", table: "kpi_shift_indicators" },
        { col: "oee", table: "kpi_shift_indicators" },
        { col: "oee_target", table: "kpi_shift_indicators" },
      ],
    },
    requireWhereClause: [
      {
        table: "screw_measurements",
        hint: "Filter on measurement_date, checkpoint, conclusion, or shift.",
      },
    ],
    shortLabel: "MRS",
    displayLabel: "MRS Analyst",
    colorClasses: "bg-green-500/15 text-green-400 border-green-400/30",
    toolDisplayLabels: { execute_mrs_sql: "MRS" },
    namespaceTokens: ["mrs", "screwing", "orders", "faults"],
  },
];

// ---------------------------------------------------------------------------
// Lookup Helper
// ---------------------------------------------------------------------------

export function getRegistryEntry(name: string): SubagentRegistryEntry | undefined {
  return SUBAGENT_REGISTRY.find((e) => e.name === name);
}

// ---------------------------------------------------------------------------
// Derived Constants — computed once at import time
// ---------------------------------------------------------------------------

export const ALL_DOMAIN_TABLES: string[] = Array.from(
  new Set(SUBAGENT_REGISTRY.flatMap((e) => Object.values(e.toolAllowedTables).flat()))
);

export const ALL_SQL_TOOL_NAMES: string[] = Array.from(
  new Set(SUBAGENT_REGISTRY.flatMap((e) => e.sqlToolNames))
);

export const TOOL_ALLOWED_TABLES_MAP: Record<string, string[]> = Object.assign(
  {},
  ...SUBAGENT_REGISTRY.map((e) => e.toolAllowedTables)
);

export const TOOL_FORBIDDEN_COLUMNS_MAP: Record<
  string,
  Array<{ col: string; table: string }>
> = Object.assign(
  {},
  ...SUBAGENT_REGISTRY.map((e) => e.toolForbiddenColumns)
);

export const REQUIRE_WHERE_CLAUSES: Array<{ table: string; hint: string }> =
  SUBAGENT_REGISTRY.flatMap((e) => e.requireWhereClause || []);

export const KNOWN_SUBAGENT_NAMES: string[] = [
  ...SUBAGENT_REGISTRY.map((e) => e.name),
  "general-purpose",
];

export const SUBAGENT_PARTIAL_TOKEN_MAP: Record<string, string> = Object.assign(
  {},
  ...SUBAGENT_REGISTRY.flatMap((e) =>
    e.namespaceTokens.map((token) => ({ [token]: e.name }))
  )
);

export const SUBAGENT_MODEL_KEY_MAP: Record<string, string> = Object.fromEntries(
  SUBAGENT_REGISTRY.map((e) => [
    e.modelKey,
    `DEEP_SUBAGENT_${e.modelKey.toUpperCase()}_MODEL`,
  ])
);

// ---------------------------------------------------------------------------
// Supervisor Tools
// ---------------------------------------------------------------------------

export const SUPERVISOR_TOOLS: unknown[] = [lookupFaultCode, saveUserSkill];

// ---------------------------------------------------------------------------
// Prompt Builders
// ---------------------------------------------------------------------------

export function buildSubagentPrompt(entry: SubagentRegistryEntry): string {
  const allowedTables = Object.values(entry.toolAllowedTables).flat();
  const forbiddenTables = ALL_DOMAIN_TABLES.filter(
    (t) => !allowedTables.includes(t)
  );
  // Extract ALL tool names (SQL + non-SQL like lookup_fault_code)
  const allToolNames = entry.tools
    .map((t) => (t as { name: string }).name)
    .join(", ");

  // 1. Role line (custom or auto-generated)
  const role =
    entry.rolePreamble ||
    `You are a ${entry.displayLabel} for Mercedes-Benz production lines in Hall 46.`;
  const intro = `${role}\nYou analyze data from ${allowedTables.map((t) => `\`${t}\``).join(" and ")} using ${allToolNames}.`;

  // 2. Domain Boundary — auto-generated from registry, stays in sync with guardrails
  const allForbiddenCols = Object.values(entry.toolForbiddenColumns).flat();
  const uniqueForbiddenCols = Array.from(new Set(allForbiddenCols.map((fc) => fc.col)));

  const boundary = `## CRITICAL: Domain Boundary
You can ONLY query ${allowedTables.map((t) => `\`${t}\``).join(", ")}. You have NO access to ${forbiddenTables.map((t) => `\`${t}\``).join(" or ")}.
Do NOT write SQL that references columns from those tables.${
    uniqueForbiddenCols.length > 0
      ? `\nSpecifically avoid: ${uniqueForbiddenCols.join(", ")}.`
      : ""
  }
If the user's question requires data from other tables, report what you CAN answer and note the limitation.`;

  // 3. Assemble: intro → boundary → shared SQL rules → domain rules → shared output format
  return `${intro}\n\n${boundary}\n\n${SHARED_SQL_RULES}\n\n${entry.domainRules}\n\n${SHARED_OUTPUT_FORMAT}`;
}

export function buildSupervisorSpecialistsBlock(): string {
  const lines = SUBAGENT_REGISTRY.map(
    (e) => `- **${e.name}**: ${e.supervisorDescription}`
  );
  return `Available specialists:\n${lines.join("\n")}`;
}
