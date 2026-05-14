import type { DomainToolDefinition, DomainToolResult } from "../../platform/types/domain-config";
import { getAgentClient } from "../../db/connection";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ALL_TABLES } from "./data-sources";

// ---------------------------------------------------------------------------
// SQL Validation
// ---------------------------------------------------------------------------

const FORBIDDEN_PATTERNS = [
  /\b(CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i,
  /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT)\b/i,
  /\b(GRANT|REVOKE|VACUUM|ANALYZE|REINDEX|CLUSTER)\b/i,
  /\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i,
  /\b(COPY|EXECUTE|PREPARE|DEALLOCATE|LOAD|pg_)\b/i,
  /\b(pg_sleep|pg_terminate|pg_cancel|lo_import|lo_export)\b/i,
];

const MAX_ROWS = 500;

function validateSql(sql: string): { valid: boolean; error?: string } {
  const trimmed = sql.trim();
  if (!/^\s*(SELECT|WITH)\b/i.test(trimmed)) {
    return { valid: false, error: "Only SELECT queries are allowed." };
  }
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { valid: false, error: `Forbidden SQL pattern: ${pattern.source}` };
    }
  }
  return { valid: true };
}

function validateTableAccess(sql: string, allowedTables: string[]): { valid: boolean; error?: string } {
  const sqlLower = sql.toLowerCase();
  const forbidden: string[] = [];
  for (const table of ALL_TABLES) {
    if (!allowedTables.includes(table)) {
      const regex = new RegExp(`\\b${table}\\b`, "i");
      if (regex.test(sqlLower)) {
        forbidden.push(table);
      }
    }
  }
  if (forbidden.length > 0) {
    return { valid: false, error: `Domain violation: cannot query ${forbidden.join(", ")}. Allowed: ${allowedTables.join(", ")}` };
  }
  return { valid: true };
}

// ---------------------------------------------------------------------------
// SQL Execution Core
// ---------------------------------------------------------------------------

async function executeSqlQuery(sql: string, allowedTables: string[]): Promise<DomainToolResult> {
  const startTime = Date.now();

  const sqlValidation = validateSql(sql);
  if (!sqlValidation.valid) {
    return { success: false, type: "error", data: null, durationMs: Date.now() - startTime, error: sqlValidation.error };
  }

  const tableValidation = validateTableAccess(sql, allowedTables);
  if (!tableValidation.valid) {
    return { success: false, type: "error", data: null, durationMs: Date.now() - startTime, error: tableValidation.error };
  }

  try {
    const client = await getAgentClient();
    try {
      await client.query("SET statement_timeout = '30s'");
      const result = await client.query(sql);
      const rows = result.rows || [];
      const rowCount = Math.min(rows.length, MAX_ROWS);

      const truncatedRows = rows.slice(0, MAX_ROWS).map((row: Record<string, unknown>) => {
        const tr: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(row)) {
          tr[key] = typeof value === "string" && value.length > 200 ? value.substring(0, 200) + "..." : value;
        }
        return tr;
      });

      return {
        success: true,
        type: "sql_result",
        data: JSON.stringify({
          rows: truncatedRows,
          rowCount,
          totalCount: rows.length,
          truncated: rows.length > MAX_ROWS,
          columns: result.fields?.map((f: { name: string }) => f.name) || [],
        }),
        rowCount,
        durationMs: Date.now() - startTime,
      };
    } finally {
      client.release();
    }
  } catch (err) {
    return {
      success: false,
      type: "error",
      data: null,
      durationMs: Date.now() - startTime,
      error: err instanceof Error ? err.message : "Query execution failed",
    };
  }
}

// ---------------------------------------------------------------------------
// Fault Code Lookup
// ---------------------------------------------------------------------------

let faultCodeDb: Record<string, { error_text: string; full_error: string }> | null = null;

function loadFaultCodes(): Record<string, { error_text: string; full_error: string }> {
  if (!faultCodeDb) {
    const candidates = [
      join(process.cwd(), "server", "data", "fault-codes.json"),
      join(process.cwd(), "dist", "data", "fault-codes.json"),
    ];
    const filePath = candidates.find(existsSync);
    if (!filePath) {
      throw new Error(`fault-codes.json not found`);
    }
    faultCodeDb = JSON.parse(readFileSync(filePath, "utf-8"));
  }
  return faultCodeDb!;
}

// ---------------------------------------------------------------------------
// Tool Definitions
// ---------------------------------------------------------------------------

const SQL_GUIDANCE =
  "Results capped at 500 rows. Prefer aggregate queries (COUNT, SUM, AVG, GROUP BY) for comprehensive analysis.";

export const TOOL_DEFINITIONS: DomainToolDefinition[] = [
  {
    name: "execute_kpi_sql",
    description:
      `Execute a read-only SQL query against kpi_shift_indicators. ` +
      `Use for production KPI analysis: delta, OEE, availability, loss categories. ${SQL_GUIDANCE}`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "SQL SELECT query against kpi_shift_indicators" },
      },
      required: ["query"],
    },
    tier: 0,
    domain: "kpi",
    allowedAgents: ["kpi_analyst", "orchestrator"],
    execute: async (input) => executeSqlQuery(input.query as string, ["kpi_shift_indicators"]),
  },
  {
    name: "execute_downtime_sql",
    description:
      `Execute a read-only SQL query against downtime_events. ` +
      `Use for downtime analysis: duration, classification, station impact. ${SQL_GUIDANCE}`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "SQL SELECT query against downtime_events" },
      },
      required: ["query"],
    },
    tier: 0,
    domain: "downtime",
    allowedAgents: ["downtime_analyst", "orchestrator"],
    execute: async (input) => executeSqlQuery(input.query as string, ["downtime_events"]),
  },
  {
    name: "execute_mrs_sql",
    description:
      `Execute a read-only SQL query against MRS tables: orders_data, faults_data, screw_measurements. ` +
      `Can JOIN across these tables using production_number. ` +
      `For screw→orders/faults joins: CAST(screw_measurements.id_value AS VARCHAR) = production_number. ` +
      `WARNING: screw_measurements has ~14.8M rows, faults_data ~377K rows — always include WHERE. ${SQL_GUIDANCE}`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "SQL SELECT query against orders_data, faults_data, screw_measurements" },
      },
      required: ["query"],
    },
    tier: 0,
    domain: "screw",
    allowedAgents: ["mrs_analyst", "quality_analyst", "orchestrator"],
    execute: async (input) => executeSqlQuery(input.query as string, ["orders_data", "faults_data", "screw_measurements"]),
  },
  {
    name: "lookup_fault_code",
    description:
      `Look up screw fault code definitions from engineering reference. ` +
      `ALWAYS call this when results contain fault_code values. Returns error_text and full_error.`,
    inputSchema: {
      type: "object",
      properties: {
        codes: {
          type: "array",
          items: { type: "string" },
          description: "Array of fault code strings (e.g. ['P90', 'A01', 'N31'])",
        },
      },
      required: ["codes"],
    },
    tier: 0,
    domain: "faults",
    allowedAgents: ["mrs_analyst", "quality_analyst", "orchestrator"],
    execute: async (input) => {
      const startTime = Date.now();
      try {
        const db = loadFaultCodes();
        const codes = input.codes as string[];
        const result: Record<string, { error_text: string; full_error: string } | string> = {};
        let foundCount = 0;

        for (const code of codes) {
          const entry = db[code] || db[code.toUpperCase()] || db[code.toLowerCase()];
          if (entry) {
            result[code] = entry;
            foundCount++;
          } else {
            result[code] = "NOT_FOUND";
          }
        }

        return {
          success: true,
          type: "lookup_result" as const,
          data: result,
          rowCount: foundCount,
          durationMs: Date.now() - startTime,
        };
      } catch (err) {
        return {
          success: false,
          type: "error" as const,
          data: null,
          durationMs: Date.now() - startTime,
          error: err instanceof Error ? err.message : "Fault code lookup failed",
        };
      }
    },
  },
  {
    name: "execute_general_sql",
    description:
      `Execute a read-only SQL query against any allowed table (kpi_shift_indicators, downtime_events, orders_data, faults_data, screw_measurements). ` +
      `Use when you need cross-domain queries or aren't sure which specific tool to use. ${SQL_GUIDANCE}`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "SQL SELECT query" },
      },
      required: ["query"],
    },
    tier: 0,
    domain: "cross_domain",
    allowedAgents: ["orchestrator"],
    execute: async (input) => executeSqlQuery(input.query as string, ALL_TABLES),
  },
];
