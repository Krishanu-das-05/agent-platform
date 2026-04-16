import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getAgentClient } from "../../db/connection";

const MAX_ROWS = 500;

interface WriterEvent {
  type: string;
  status: string;
  query?: string;
  rowCount?: number;
  totalCount?: number;
  truncated?: boolean;
  error?: string;
}

function emitWriter(config: Record<string, unknown>, event: WriterEvent) {
  const writer = config?.writer as ((ev: WriterEvent) => void) | undefined;
  if (typeof writer === "function") {
    writer(event);
  }
}

async function executeQuery(
  sqlQuery: string,
  config: Record<string, unknown>
): Promise<string> {
  try {
    emitWriter(config, {
      type: "sql_progress",
      status: "executing",
      query: sqlQuery.substring(0, 100),
    });

    const baseSql = sqlQuery.replace(/;$/, "").trim();

    const runDataQuery = async () => {
      const client = await getAgentClient();
      try {
        await client.query("SET statement_timeout = '30s'");
        return await client.query(sqlQuery);
      } finally {
        client.release();
      }
    };

    const result = await runDataQuery();
    const rows = result.rows || [];
    const rowCount = rows.length;

    let totalCount: number | null = null;
    let truncated = false;

    if (rowCount >= MAX_ROWS) {
      const strippedSql = baseSql
        .replace(/\bLIMIT\s+\d+/gi, "")
        .replace(/\bOFFSET\s+\d+/gi, "");
      const countSql = `SELECT COUNT(*) AS total FROM (${strippedSql}) AS _count_subq`;
      const client = await getAgentClient();
      try {
        await client.query("SET statement_timeout = '5s'");
        const countResult = await client.query(countSql);
        totalCount = parseInt(countResult.rows[0]?.total, 10) || null;
      } catch {
        totalCount = null;
      } finally {
        client.release();
      }
      truncated = totalCount === null || totalCount > rowCount;
    }

    const truncatedRows = rows.map((row: Record<string, unknown>) => {
      const tr: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) {
        if (typeof value === "string" && value.length > 200) {
          tr[key] = value.substring(0, 200) + "...";
        } else {
          tr[key] = value;
        }
      }
      return tr;
    });

    emitWriter(config, {
      type: "sql_progress",
      status: "complete",
      query: sqlQuery.substring(0, 100),
      rowCount,
      totalCount: totalCount ?? undefined,
      truncated,
    });

    return JSON.stringify({
      rows: truncatedRows,
      rowCount,
      totalCount: totalCount ?? rowCount,
      truncated,
      columns: result.fields?.map((f: { name: string }) => f.name) || [],
      query: sqlQuery,
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : "Query execution failed";
    emitWriter(config, {
      type: "sql_progress",
      status: "error",
      query: sqlQuery.substring(0, 100),
      error: errorMsg,
    });
    return JSON.stringify({
      error: errorMsg,
      rows: [],
      rowCount: 0,
    });
  }
}

const SQL_AGGREGATE_GUIDANCE =
  "IMPORTANT: Results are capped at 500 rows. If the result includes totalCount > rowCount, the data was truncated. " +
  "Prefer aggregate queries (COUNT, SUM, AVG, MIN, MAX, GROUP BY) for comprehensive analysis instead of selecting raw rows. " +
  "The response includes rowCount (returned rows), and when truncated: totalCount (actual matching rows) and truncated: true.";


export const executeKpiSql = tool(
  async ({ query: sqlQuery }, config): Promise<string> => {
    return executeQuery(sqlQuery, (config as unknown as Record<string, unknown>) || {});
  },
  {
    name: "execute_kpi_sql",
    description:
      "Execute a read-only SQL query against the kpi_shift_indicators table only. " +
      "Use for production KPI analysis including delta, OEE, availability, and loss categories. " +
      SQL_AGGREGATE_GUIDANCE,
    schema: z.object({
      query: z.string().describe("The SQL SELECT query to execute against kpi_shift_indicators"),
    }),
  }
);

export const executeDowntimeSql = tool(
  async ({ query: sqlQuery }, config): Promise<string> => {
    return executeQuery(sqlQuery, (config as unknown as Record<string, unknown>) || {});
  },
  {
    name: "execute_downtime_sql",
    description:
      "Execute a read-only SQL query against the downtime_events table only. " +
      "Use for downtime analysis including duration, classification, and station impact. " +
      SQL_AGGREGATE_GUIDANCE,
    schema: z.object({
      query: z.string().describe("The SQL SELECT query to execute against downtime_events"),
    }),
  }
);

export const executeMrsSql = tool(
  async ({ query: sqlQuery }, config): Promise<string> => {
    return executeQuery(sqlQuery, (config as unknown as Record<string, unknown>) || {});
  },
  {
    name: "execute_mrs_sql",
    description:
      "Execute a read-only SQL query against MRS tables: orders_data, faults_data, screw_measurements. " +
      "Can JOIN across these tables using production_number as the join key. " +
      "For screw→orders/faults joins: CAST(screw_measurements.id_value AS VARCHAR) = production_number. " +
      "WARNING: screw_measurements has ~14.8M rows, faults_data has ~377K rows. Always include a WHERE clause for large tables. " +
      SQL_AGGREGATE_GUIDANCE,
    schema: z.object({
      query: z.string().describe("SQL SELECT query against MRS tables (orders_data, faults_data, screw_measurements)"),
    }),
  }
);
