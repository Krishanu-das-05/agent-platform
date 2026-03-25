import { AgentState } from "../state";
import { query } from "../../db/connection";
import { getConfig } from "../../config";
import { dispatchCustomEvent } from "@langchain/core/callbacks/dispatch";
import { SEMANTIC_DICTIONARY } from "../prompts/load-context";
import { DEFAULT_WINDOW_DAYS } from "../../domain/constants";
import { getDefaultDateRange } from "../../routes/helpers";


let cachedSchemaContext: string | null = null;

interface DataStatistics {
  latestKpiDate: string | null;
  latestDowntimeDate: string | null;
  latestScrewDate: string | null;
  avgDailyDowntimeSeconds: number | null;
  avgDailyDelta: number | null;
  downtimeTypeDistribution: Array<{ type: string; percentage: number }>;
  topClassification2: Array<{ name: string; count: number }>;
  screwNioRate: number | null;
  screwTotalCount: number | null;
}

let cachedDataStatistics: DataStatistics | null = null;
let dataStatisticsCacheTime: number = 0;
const DATA_STATS_TTL_MS = 30 * 60 * 1000;

async function buildDataStatistics(): Promise<DataStatistics> {
  const now = Date.now();
  if (cachedDataStatistics && (now - dataStatisticsCacheTime) < DATA_STATS_TTL_MS) {
    return cachedDataStatistics;
  }

  const sc = getConfig().agentDataSchema;
  const latestDates = await query<{ source: string; latest_date: string | null }>(`
    SELECT 'kpi' as source, MAX(production_day)::text as latest_date FROM ${sc}.kpi_shift_indicators WHERE shift != 0
    UNION ALL
    SELECT 'downtime', MAX(production_day)::text FROM ${sc}.downtime_events WHERE shift_number != 0
    UNION ALL
    SELECT 'screw', MAX(measurement_date::date)::text FROM ${sc}.screw_measurements
  `);

  const avgMetrics = await query<{ avg_daily_downtime: string | null; avg_daily_delta: string | null }>(`
    WITH recent_days AS (
      SELECT DISTINCT production_day FROM ${sc}.kpi_shift_indicators
      WHERE shift != 0
      ORDER BY production_day DESC LIMIT 30
    ),
    daily_downtime AS (
      SELECT production_day, SUM(downtime_duration) as total_sec
      FROM ${sc}.downtime_events
      WHERE shift_number != 0
        AND production_day IN (SELECT production_day FROM recent_days)
      GROUP BY production_day
    ),
    daily_delta AS (
      SELECT production_day, SUM(CAST(delta AS NUMERIC)) as total_delta
      FROM ${sc}.kpi_shift_indicators
      WHERE shift != 0
        AND production_day IN (SELECT production_day FROM recent_days)
      GROUP BY production_day
    )
    SELECT
      (SELECT ROUND(AVG(total_sec)::numeric, 1) FROM daily_downtime) as avg_daily_downtime,
      (SELECT ROUND(AVG(total_delta)::numeric, 1) FROM daily_delta) as avg_daily_delta
  `);

  const typeDistribution = await query<{ type: string; percentage: string }>(`
    WITH recent_days AS (
      SELECT DISTINCT production_day FROM ${sc}.downtime_events
      WHERE shift_number != 0
      ORDER BY production_day DESC LIMIT 30
    ),
    totals AS (
      SELECT downtime_type, SUM(downtime_duration) as type_total
      FROM ${sc}.downtime_events
      WHERE shift_number != 0
        AND production_day IN (SELECT production_day FROM recent_days)
      GROUP BY downtime_type
    )
    SELECT downtime_type as type, ROUND(100.0 * type_total / NULLIF(SUM(type_total) OVER (), 0), 1) as percentage
    FROM totals
    ORDER BY type_total DESC
  `);

  const topClass2 = await query<{ name: string; count: string }>(`
    WITH recent_days AS (
      SELECT DISTINCT production_day FROM ${sc}.downtime_events
      WHERE shift_number != 0
      ORDER BY production_day DESC LIMIT 30
    )
    SELECT classification_2 as name, COUNT(*) as count
    FROM ${sc}.downtime_events
    WHERE shift_number != 0
      AND classification_2 IS NOT NULL
      AND production_day IN (SELECT production_day FROM recent_days)
    GROUP BY classification_2
    ORDER BY count DESC
    LIMIT 5
  `);

  const screwStats = await query<{ total_count: string; nio_rate: string | null }>(`
    SELECT
      COUNT(*) as total_count,
      ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
    FROM ${sc}.screw_measurements
  `).catch(() => ({ rows: [{ total_count: "0", nio_rate: null }], rowCount: 0 }));

  const kpiRow = latestDates.rows.find(r => r.source === 'kpi');
  const dtRow = latestDates.rows.find(r => r.source === 'downtime');
  const screwRow = latestDates.rows.find(r => r.source === 'screw');
  const avgRow = avgMetrics.rows[0];
  const screwStatsRow = screwStats.rows[0];

  const stats: DataStatistics = {
    latestKpiDate: kpiRow?.latest_date || null,
    latestDowntimeDate: dtRow?.latest_date || null,
    latestScrewDate: screwRow?.latest_date || null,
    avgDailyDowntimeSeconds: avgRow?.avg_daily_downtime ? parseFloat(avgRow.avg_daily_downtime) : null,
    avgDailyDelta: avgRow?.avg_daily_delta ? parseFloat(avgRow.avg_daily_delta) : null,
    downtimeTypeDistribution: typeDistribution.rows.map(r => ({
      type: r.type,
      percentage: parseFloat(r.percentage),
    })),
    topClassification2: topClass2.rows.map(r => ({
      name: r.name,
      count: parseInt(r.count),
    })),
    screwNioRate: screwStatsRow?.nio_rate ? parseFloat(screwStatsRow.nio_rate) : null,
    screwTotalCount: screwStatsRow?.total_count ? parseInt(screwStatsRow.total_count) : null,
  };

  cachedDataStatistics = stats;
  dataStatisticsCacheTime = now;
  return stats;
}

const SCHEMA_TTL_MS = 60 * 60 * 1000;
let schemaCacheTime: number = 0;

async function buildSchemaContext(): Promise<string> {
  if (cachedSchemaContext && (Date.now() - schemaCacheTime) < SCHEMA_TTL_MS) return cachedSchemaContext;
  
  const sc = getConfig().agentDataSchema;
  const columnsResult = await query<{ table_name: string; column_name: string; data_type: string; is_nullable: string }>(`
    SELECT table_name, column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema = '${sc}' AND table_name IN ('kpi_shift_indicators', 'downtime_events', 'screw_measurements')
    ORDER BY table_name, ordinal_position
  `);
  
  const kpiCountResult = await query<{ count: string }>(`SELECT COUNT(*) as count FROM ${sc}.kpi_shift_indicators`);
  const dtCountResult = await query<{ count: string }>(`SELECT COUNT(*) as count FROM ${sc}.downtime_events`);
  const screwCountResult = await query<{ count: string }>(`SELECT COUNT(*) as count FROM ${sc}.screw_measurements`).catch(() => ({ rows: [{ count: "0" }], rowCount: 0 }));
  
  const distinctValues = await query<{ field: string; values: string[] }>(`
    SELECT 
      'production_lines' as field, array_agg(DISTINCT band_to_display) as values FROM ${sc}.kpi_shift_indicators
    UNION ALL
    SELECT 
      'kpi_names' as field, array_agg(DISTINCT kpi_name) as values FROM ${sc}.kpi_shift_indicators
    UNION ALL
    SELECT
      'downtime_types' as field, array_agg(DISTINCT downtime_type) FILTER (WHERE downtime_type IS NOT NULL) as values FROM ${sc}.downtime_events
    UNION ALL
    SELECT
      'shifts' as field, array_agg(DISTINCT shift::text) as values FROM ${sc}.kpi_shift_indicators
    UNION ALL
    SELECT
      'classification_2_values' as field, array_agg(DISTINCT classification_2) FILTER (WHERE classification_2 IS NOT NULL) as values FROM ${sc}.downtime_events
    UNION ALL
    SELECT
      'gae_waterfall_values' as field, array_agg(DISTINCT gae_waterfall) FILTER (WHERE gae_waterfall IS NOT NULL) as values FROM ${sc}.downtime_events
    UNION ALL
    SELECT
      'screw_conclusions' as field, array_agg(DISTINCT conclusion) as values FROM ${sc}.screw_measurements
    UNION ALL
    SELECT
      'screw_code_systems' as field, array_agg(DISTINCT code_system) FILTER (WHERE code_system IS NOT NULL) as values FROM ${sc}.screw_measurements
    UNION ALL
    SELECT
      'screw_fault_codes' as field, array_agg(DISTINCT fault_code) FILTER (WHERE fault_code IS NOT NULL) as values FROM ${sc}.screw_measurements
  `);
  
  const columns = columnsResult.rows;
  const tables: Record<string, typeof columns> = {};
  for (const col of columns) {
    if (!tables[col.table_name]) tables[col.table_name] = [];
    tables[col.table_name].push(col);
  }
  
  let context = `## Database Schema\n\n`;
  context += `You have access to 3 PostgreSQL tables:\n\n`;
  
  const tableCounts: Record<string, string> = {
    kpi_shift_indicators: kpiCountResult.rows[0]?.count || '0',
    downtime_events: dtCountResult.rows[0]?.count || '0',
    screw_measurements: screwCountResult.rows[0]?.count || '0',
  };
  
  for (const [tableName, cols] of Object.entries(tables)) {
    const count = tableCounts[tableName] || '0';
    context += `### ${tableName} (${count} rows)\n`;
    context += `| Column | Type | Nullable |\n|--------|------|----------|\n`;
    for (const col of cols) {
      context += `| ${col.column_name} | ${col.data_type} | ${col.is_nullable} |\n`;
    }
    context += `\n`;
  }
  
  context += `### Key Enumeration Values\n`;
  for (const row of distinctValues.rows) {
    if (row.values && row.values.length > 0) {
      const vals = row.values.slice(0, 30);
      context += `- **${row.field}**: ${vals.join(", ")}\n`;
    }
  }

  context += SEMANTIC_DICTIONARY;

  const dateRanges = await query<{ source: string; min_date: string; max_date: string }>(`
    SELECT 'kpi' as source, MIN(production_day)::text as min_date, MAX(production_day)::text as max_date FROM ${sc}.kpi_shift_indicators
    UNION ALL
    SELECT 'downtime', MIN(production_day)::text, MAX(production_day)::text FROM ${sc}.downtime_events
    UNION ALL
    SELECT 'screw_measurements', MIN(measurement_date::date)::text, MAX(measurement_date::date)::text FROM ${sc}.screw_measurements
  `);
  context += `\n## Data Boundaries (live)\n`;
  for (const row of dateRanges.rows) {
    context += `- ${row.source}: ${row.min_date} to ${row.max_date}\n`;
  }
  context += `- Overlap window: Only dates present in BOTH tables have combined KPI + downtime data\n`;

  if (DEFAULT_WINDOW_DAYS !== null) {
    const windowRange = await getDefaultDateRange();
    context += `\n## Data Window Policy\n`;
    context += `Only the last ${DEFAULT_WINDOW_DAYS} days of data are accessible (from ${windowRange.from} to ${windowRange.to}).\n`;
    context += `Queries referencing dates outside this range will return no results. Always constrain your queries to this window.\n`;
  }
  
  cachedSchemaContext = context;
  schemaCacheTime = Date.now();
  return context;
}

export async function loadContext(state: typeof AgentState.State) {
  await dispatchCustomEvent("agent_progress", {
    step: "load_context",
    message: "Loading database schema...",
  });
  
  const [schemaContext, dataStatistics] = await Promise.all([
    buildSchemaContext(),
    buildDataStatistics(),
  ]);

  let enrichedContext = schemaContext;
  enrichedContext += `\n\n## Live Data Statistics (refreshed every 30 minutes)\n`;
  enrichedContext += `- Latest KPI date: ${dataStatistics.latestKpiDate || "unknown"}\n`;
  enrichedContext += `- Latest downtime date: ${dataStatistics.latestDowntimeDate || "unknown"}\n`;
  enrichedContext += `- Latest screw measurement date: ${dataStatistics.latestScrewDate || "unknown"}\n`;
  enrichedContext += `- Average daily downtime (last 30 days): ${dataStatistics.avgDailyDowntimeSeconds != null ? Math.round(dataStatistics.avgDailyDowntimeSeconds / 60) : "unknown"} minutes (${dataStatistics.avgDailyDowntimeSeconds ?? "unknown"} seconds)\n`;
  enrichedContext += `- Average daily delta (last 30 days): ${dataStatistics.avgDailyDelta ?? "unknown"} units\n`;
  if (dataStatistics.screwTotalCount && dataStatistics.screwTotalCount > 0) {
    enrichedContext += `- Screw measurements: ${dataStatistics.screwTotalCount.toLocaleString()} total, overall NIO rate: ${dataStatistics.screwNioRate ?? "unknown"}%\n`;
  }
  if (dataStatistics.downtimeTypeDistribution.length > 0) {
    enrichedContext += `- Downtime type distribution: ${dataStatistics.downtimeTypeDistribution.map(d => `${d.type} ${d.percentage}%`).join(", ")}\n`;
  }
  if (dataStatistics.topClassification2.length > 0) {
    enrichedContext += `- Top classification_2 values: ${dataStatistics.topClassification2.map(c => `${c.name} (${c.count} events)`).join(", ")}\n`;
  }

  return {
    schemaContext: enrichedContext,
    dataStatistics,
  };
}
