import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getAgentClient } from "../../db/connection";

const FORBIDDEN_PATTERNS = [
  /\b(CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i,
  /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT)\b/i,
  /\b(GRANT|REVOKE|VACUUM|ANALYZE|REINDEX|CLUSTER)\b/i,
  /\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i,
  /\b(COPY|EXECUTE|PREPARE|DEALLOCATE|LOAD|pg_)\b/i,
  /\b(pg_sleep|pg_terminate|pg_cancel|lo_import|lo_export)\b/i,
];

const ALLOWED_TABLES = ["kpi_shift_indicators", "downtime_events", "screw_measurements"];

const MAX_ROWS = 500;

function validateSql(sql: string): { valid: boolean; error?: string } {
  const trimmed = sql.trim();

  if (!/^\s*(SELECT|WITH)\b/i.test(trimmed)) {
    return { valid: false, error: "Only SELECT queries are allowed. Query must start with SELECT or WITH." };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { valid: false, error: `Forbidden SQL pattern detected: ${pattern.source}` };
    }
  }

  const tableRefPattern = /\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi;
  let match;
  while ((match = tableRefPattern.exec(trimmed)) !== null) {
    const tableName = match[1].toLowerCase();
    if (!ALLOWED_TABLES.includes(tableName) && tableName !== 'lateral' && tableName !== 'unnest') {
      return { valid: false, error: `Table '${tableName}' is not accessible. Allowed tables: ${ALLOWED_TABLES.join(", ")}` };
    }
  }

  return { valid: true };
}

function addRowLimit(sql: string): string {
  const trimmed = sql.trim().replace(/;$/, "");
  if (/\bLIMIT\s+\d+/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} LIMIT ${MAX_ROWS}`;
}

export const executeSqlTool = tool(
  async ({ query: sqlQuery }): Promise<string> => {
    try {
      const validation = validateSql(sqlQuery);
      if (!validation.valid) {
        return JSON.stringify({
          error: validation.error,
          rows: [],
          rowCount: 0
        });
      }

      const limitedQuery = addRowLimit(sqlQuery);

      const client = await getAgentClient();
      try {
        await client.query("SET statement_timeout = '60s'");
        const result = await client.query(limitedQuery);

        const rows = result.rows || [];
        const rowCount = rows.length;

        const truncatedRows = rows.map((row: Record<string, unknown>) => {
          const truncated: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(row)) {
            if (typeof value === "string" && value.length > 200) {
              truncated[key] = value.substring(0, 200) + "...";
            } else {
              truncated[key] = value;
            }
          }
          return truncated;
        });

        return JSON.stringify({
          rows: truncatedRows,
          rowCount,
          columns: result.fields?.map((f: { name: string }) => f.name) || [],
          query: limitedQuery,
        });
      } finally {
        client.release();
      }
    } catch (error: unknown) {
      return JSON.stringify({
        error: error instanceof Error ? error.message : "Query execution failed",
        rows: [],
        rowCount: 0,
      });
    }
  },
  {
    name: "execute_sql",
    description: "Execute a read-only SQL query against the production database. Only SELECT queries on kpi_shift_indicators, downtime_events, and screw_measurements tables are allowed. Returns rows as JSON. Max 500 rows per query. Use this to analyze production KPIs, downtime events, screw quality measurements, and manufacturing performance metrics.",
    schema: z.object({
      query: z.string().describe("The SQL SELECT query to execute"),
    }),
  }
);
