import { z } from "zod";
import { query, getClient } from "../db/connection";
import { MODELS } from "./config";
import { createModel } from "./openai";
import { DEFAULT_WINDOW_DAYS } from "../domain/constants";
import { getDefaultDateRange } from "../routes/helpers";

const IssueSchema = z.object({
  issues: z.array(z.object({
    title: z.string(),
    severity: z.enum(["critical", "high", "medium", "low"]),
    metric: z.string(),
    metricLabel: z.string(),
    deviation: z.string(),
    description: z.string(),
    suggestedQuestion: z.string(),
    icon: z.enum(["alert_triangle", "trending_down", "clock", "zap", "bar_chart", "wrench"]),
  })).describe("Ranked list of production issues, most impactful first (max 5)"),
});

type ScanFilters = {
  includePlanned?: boolean;
  includeAbnehmer?: boolean;
  includeZubringer?: boolean;
  dateFrom?: string;
  dateTo?: string;
};

function buildFilterClauses(filters: ScanFilters, prefix: "de" | "" = ""): string {
  const p = prefix ? `${prefix}.` : "";
  const clauses: string[] = [];
  if (!filters.includePlanned) {
    clauses.push(`${p}downtime_type != 'StillstandGesteuert'`);
  }
  if (filters.includeAbnehmer === false) {
    clauses.push(`(${p}classification_2 IS NULL OR ${p}classification_2 != 'Abnehmer')`);
  }
  if (filters.includeZubringer === false) {
    clauses.push(`(${p}classification_2 IS NULL OR ${p}classification_2 != 'Zubringer')`);
  }
  return clauses.length > 0 ? " AND " + clauses.join(" AND ") : "";
}

async function getLatestDates(): Promise<{ kpiDate: string; downtimeDate: string; screwDate: string }> {
  const [kpiRes, dtRes, screwRes] = await Promise.all([
    query<{ d: string }>(`SELECT MAX(production_day)::text as d FROM kpi_shift_indicators WHERE kpi_name='FW4SFFW4' AND shift != 0`),
    query<{ d: string }>(`SELECT MAX(production_day)::text as d FROM downtime_events WHERE kpi_name='FW4SFFW4' AND shift_number != 0`),
    query<{ d: string }>(`SELECT MAX(measurement_date::date)::text as d FROM screw_measurements`),
  ]);
  const { getDefaultDateRange } = await import("../routes/helpers");
  const fallback = await getDefaultDateRange();
  return {
    kpiDate: kpiRes.rows[0]?.d || fallback.to,
    downtimeDate: dtRes.rows[0]?.d || fallback.to,
    screwDate: screwRes.rows[0]?.d || fallback.to,
  };
}

type DiagnosticQuery = { name: string; sql: string; params: (string | number)[] };

class ParamBuilder {
  private params: (string | number)[] = [];
  add(value: string | number): string {
    this.params.push(value);
    return `$${this.params.length}`;
  }
  build(): (string | number)[] {
    return this.params;
  }
}

function buildDiagnosticQueries(latestDate: string, filters: ScanFilters, screwDate?: string): Record<string, DiagnosticQuery> {
  const fc = buildFilterClauses(filters);
  const qualityDate = screwDate || latestDate;
  const hasDateRange = !!(filters.dateFrom && filters.dateTo);

  function dateConstraint(pb: ParamBuilder, column: string = "production_day"): string {
    if (hasDateRange) {
      return `${column} >= ${pb.add(filters.dateFrom!)} AND ${column} <= ${pb.add(filters.dateTo!)}`;
    }
    return `${column} <= ${pb.add(latestDate)} AND ${column} >= ${pb.add(latestDate)}::date - INTERVAL '7 days'`;
  }

  function baselineRange(pb: ParamBuilder, column: string = "production_day"): string {
    if (filters.dateFrom) {
      return `${column} >= ${pb.add(filters.dateFrom)}::date - INTERVAL '7 days' AND ${column} < ${pb.add(filters.dateFrom)}`;
    }
    return `${column} >= ${pb.add(latestDate)}::date - INTERVAL '14 days' AND ${column} < ${pb.add(latestDate)}::date - INTERVAL '7 days'`;
  }

  function qualityDateConstraint(pb: ParamBuilder): string {
    if (hasDateRange) {
      return `measurement_date::date >= ${pb.add(filters.dateFrom!)} AND measurement_date::date <= ${pb.add(filters.dateTo!)}`;
    }
    return `measurement_date::date <= ${pb.add(qualityDate)} AND measurement_date::date >= ${pb.add(qualityDate)}::date - INTERVAL '7 days'`;
  }

  function qualityBaselineRange(pb: ParamBuilder): string {
    if (filters.dateFrom) {
      return `measurement_date::date >= ${pb.add(filters.dateFrom)}::date - INTERVAL '7 days' AND measurement_date::date < ${pb.add(filters.dateFrom)}`;
    }
    return `measurement_date::date >= ${pb.add(qualityDate)}::date - INTERVAL '14 days' AND measurement_date::date < ${pb.add(qualityDate)}::date - INTERVAL '7 days'`;
  }

  function qualityBaselineEnd(pb: ParamBuilder): string {
    if (filters.dateFrom) {
      return pb.add(filters.dateFrom);
    }
    return `${pb.add(qualityDate)}::date - INTERVAL '7 days'`;
  }

  const pb1 = new ParamBuilder();
  const dc1 = dateConstraint(pb1);
  const bl1 = baselineRange(pb1);
  const dailyDelta: DiagnosticQuery = {
    name: "daily_production_delta",
    params: pb1.build(),
    sql: `
        WITH recent AS (
          SELECT production_day,
            SUM(CAST(actual AS NUMERIC)) as actual,
            SUM(CAST(plan AS NUMERIC)) as plan,
            SUM(CAST(delta AS NUMERIC)) as delta
          FROM kpi_shift_indicators
          WHERE kpi_name = 'FW4SFFW4' AND shift != 0
            AND ${dc1}
          GROUP BY production_day
          ORDER BY delta ASC
          LIMIT 3
        ),
        baseline AS (
          SELECT ROUND(AVG(daily_delta)::numeric, 1) as avg_delta
          FROM (
            SELECT production_day, SUM(CAST(delta AS NUMERIC)) as daily_delta
            FROM kpi_shift_indicators
            WHERE kpi_name = 'FW4SFFW4' AND shift != 0
              AND ${bl1}
            GROUP BY production_day
          ) b
        )
        SELECT r.production_day, r.actual, r.plan, r.delta,
               bl.avg_delta as baseline_avg_delta
        FROM recent r, baseline bl
        ORDER BY r.delta ASC`,
  };

  const pb2 = new ParamBuilder();
  const dc2 = dateConstraint(pb2);
  const bl2 = baselineRange(pb2);
  const topStations: DiagnosticQuery = {
    name: "top_downtime_stations",
    params: pb2.build(),
    sql: `
        WITH station_totals AS (
          SELECT production_station,
            ROUND(SUM(downtime_duration)::numeric, 1) as total_seconds,
            COUNT(*) as event_count
          FROM downtime_events
          WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
            AND ${dc2}
            AND production_station ~ '^3[2-3][0-9]$'
            ${fc}
          GROUP BY production_station
          ORDER BY total_seconds DESC
          LIMIT 5
        ),
        baseline AS (
          SELECT production_station,
            ROUND(AVG(daily_total)::numeric, 1) as avg_seconds
          FROM (
            SELECT production_station, production_day,
              SUM(downtime_duration) as daily_total
            FROM downtime_events
            WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
              AND ${bl2}
              AND production_station ~ '^3[2-3][0-9]$'
              ${fc}
            GROUP BY production_station, production_day
          ) b
          GROUP BY production_station
        )
        SELECT st.production_station, st.total_seconds, st.event_count,
               COALESCE(bl.avg_seconds, 0) as baseline_avg
        FROM station_totals st
        LEFT JOIN baseline bl ON st.production_station = bl.production_station
        ORDER BY st.total_seconds DESC`,
  };

  const pb3 = new ParamBuilder();
  const dc3a = dateConstraint(pb3);
  const dc3b = dateConstraint(pb3);
  const topCategories: DiagnosticQuery = {
    name: "top_downtime_categories",
    params: pb3.build(),
    sql: `
        WITH cat_totals AS (
          SELECT COALESCE(classification_2, 'Unclassified') as category,
            ROUND(SUM(downtime_duration)::numeric, 1) as total_seconds,
            COUNT(*) as event_count
          FROM downtime_events
          WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
            AND ${dc3a}
            ${fc}
          GROUP BY classification_2
          ORDER BY total_seconds DESC
          LIMIT 5
        ),
        total AS (
          SELECT ROUND(SUM(downtime_duration)::numeric, 1) as grand_total
          FROM downtime_events
          WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
            AND ${dc3b}
            ${fc}
        )
        SELECT ct.category, ct.total_seconds, ct.event_count,
               ROUND((ct.total_seconds / NULLIF(t.grand_total, 0) * 100)::numeric, 1) as pct_of_total
        FROM cat_totals ct, total t
        ORDER BY ct.total_seconds DESC`,
  };

  const pb4 = new ParamBuilder();
  const dc4 = dateConstraint(pb4);
  const peakHours: DiagnosticQuery = {
    name: "peak_downtime_hours",
    params: pb4.build(),
    sql: `
        SELECT EXTRACT(HOUR FROM start_time)::int as hour,
          ROUND(SUM(downtime_duration)::numeric, 1) as total_seconds,
          COUNT(*) as event_count
        FROM downtime_events
        WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
          AND ${dc4}
          ${fc}
        GROUP BY EXTRACT(HOUR FROM start_time)
        ORDER BY total_seconds DESC
        LIMIT 3`,
  };

  const pb5 = new ParamBuilder();
  const dc5 = dateConstraint(pb5);
  const bl5 = baselineRange(pb5);
  const oeeDrops: DiagnosticQuery = {
    name: "oee_availability_drops",
    params: pb5.build(),
    sql: `
        WITH daily_oee AS (
          SELECT production_day,
            ROUND(AVG(CAST(oee AS NUMERIC))::numeric, 1) as avg_oee,
            ROUND(AVG(CAST(availability AS NUMERIC))::numeric, 1) as avg_avail
          FROM kpi_shift_indicators
          WHERE kpi_name = 'FW4SFFW4' AND shift != 0
            AND ${dc5}
          GROUP BY production_day
        ),
        baseline AS (
          SELECT ROUND(AVG(CAST(oee AS NUMERIC))::numeric, 1) as avg_oee,
                 ROUND(AVG(CAST(availability AS NUMERIC))::numeric, 1) as avg_avail
          FROM kpi_shift_indicators
          WHERE kpi_name = 'FW4SFFW4' AND shift != 0
            AND ${bl5}
        )
        SELECT d.production_day, d.avg_oee, d.avg_avail,
               bl.avg_oee as baseline_oee, bl.avg_avail as baseline_avail
        FROM daily_oee d, baseline bl
        WHERE d.avg_oee < bl.avg_oee - 5
           OR d.avg_avail < bl.avg_avail - 5
        ORDER BY d.avg_oee ASC
        LIMIT 3`,
  };

  const pb6 = new ParamBuilder();
  const qdc6 = qualityDateConstraint(pb6);
  const qbl6 = qualityBaselineRange(pb6);
  const nioRateSpikes: DiagnosticQuery = {
    name: "quality_nio_rate_spikes",
    params: pb6.build(),
    sql: `
        WITH daily_nio AS (
          SELECT measurement_date::date as day,
            COUNT(*) as total_screws,
            COUNT(*) FILTER (WHERE conclusion = 'NIO') as nio_count,
            ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
          FROM screw_measurements
          WHERE ${qdc6}
          GROUP BY measurement_date::date
          HAVING COUNT(*) > 100
        ),
        baseline AS (
          SELECT ROUND(AVG(nio_rate)::numeric, 2) as avg_nio_rate
          FROM (
            SELECT measurement_date::date as day,
              ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
            FROM screw_measurements
            WHERE ${qbl6}
            GROUP BY measurement_date::date
            HAVING COUNT(*) > 100
          ) b
        )
        SELECT d.day, d.total_screws, d.nio_count, d.nio_rate,
               bl.avg_nio_rate as baseline_nio_rate,
               ROUND((d.nio_rate / NULLIF(bl.avg_nio_rate, 0))::numeric, 2) as ratio_to_baseline
        FROM daily_nio d, baseline bl
        WHERE d.nio_rate > bl.avg_nio_rate * 1.3
        ORDER BY d.nio_rate DESC
        LIMIT 3`,
  };

  const pb7 = new ParamBuilder();
  const qdc7 = qualityDateConstraint(pb7);
  const qbe7 = qualityBaselineEnd(pb7);
  const qbe7b = qualityBaselineEnd(pb7);
  const stationQualityAnomalies: DiagnosticQuery = {
    name: "station_quality_anomalies",
    params: pb7.build(),
    sql: `
        WITH recent_station AS (
          SELECT unnest(stations) as station_id,
            COUNT(*) as total_screws,
            COUNT(*) FILTER (WHERE conclusion = 'NIO') as nio_count,
            ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
          FROM screw_measurements
          WHERE ${qdc7}
          GROUP BY unnest(stations)
          HAVING COUNT(*) > 50
        ),
        baseline_station AS (
          SELECT unnest(stations) as station_id,
            ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as baseline_nio_rate
          FROM screw_measurements
          WHERE measurement_date::date < ${qbe7}
            AND measurement_date::date >= ${qbe7b}::date - INTERVAL '14 days'
          GROUP BY unnest(stations)
          HAVING COUNT(*) > 50
        )
        SELECT rs.station_id, rs.total_screws, rs.nio_count, rs.nio_rate,
               bs.baseline_nio_rate,
               ROUND((rs.nio_rate / NULLIF(bs.baseline_nio_rate, 0))::numeric, 2) as ratio_to_baseline
        FROM recent_station rs
        LEFT JOIN baseline_station bs ON rs.station_id = bs.station_id
        WHERE rs.nio_rate > COALESCE(bs.baseline_nio_rate, 0) * 1.3
        ORDER BY rs.nio_rate DESC
        LIMIT 5`,
  };

  const pb8 = new ParamBuilder();
  const qdc8 = qualityDateConstraint(pb8);
  const dc8 = dateConstraint(pb8);
  const qbl8 = qualityBaselineRange(pb8);
  const bl8 = baselineRange(pb8);
  const qualityDowntimeCorrelation: DiagnosticQuery = {
    name: "quality_downtime_correlation",
    params: pb8.build(),
    sql: `
        WITH screw_daily AS (
          SELECT measurement_date::date as day,
            ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
          FROM screw_measurements
          WHERE ${qdc8}
          GROUP BY measurement_date::date
          HAVING COUNT(*) > 100
        ),
        downtime_daily AS (
          SELECT production_day,
            ROUND(SUM(downtime_duration)::numeric, 1) as total_seconds
          FROM downtime_events
          WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
            AND ${dc8}
            ${fc}
          GROUP BY production_day
        ),
        baselines AS (
          SELECT
            (SELECT ROUND(AVG(nio_rate)::numeric, 2) FROM (
              SELECT measurement_date::date as day,
                ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
              FROM screw_measurements
              WHERE ${qbl8}
              GROUP BY measurement_date::date
              HAVING COUNT(*) > 100
            ) x) as avg_nio_rate,
            (SELECT ROUND(AVG(daily_total)::numeric, 1) FROM (
              SELECT production_day, SUM(downtime_duration) as daily_total
              FROM downtime_events
              WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
                AND ${bl8}
              GROUP BY production_day
            ) y) as avg_downtime
        )
        SELECT s.day, s.nio_rate, d.total_seconds as downtime_seconds,
               bl.avg_nio_rate as baseline_nio_rate, bl.avg_downtime as baseline_downtime,
               ROUND((s.nio_rate / NULLIF(bl.avg_nio_rate, 0))::numeric, 2) as nio_ratio,
               ROUND((d.total_seconds / NULLIF(bl.avg_downtime, 0))::numeric, 2) as downtime_ratio
        FROM screw_daily s
        JOIN downtime_daily d ON s.day = d.production_day
        CROSS JOIN baselines bl
        WHERE s.nio_rate > COALESCE(bl.avg_nio_rate, 0) * 1.2
          AND d.total_seconds > COALESCE(bl.avg_downtime, 0) * 1.2
        ORDER BY (s.nio_rate / NULLIF(bl.avg_nio_rate, 0)) + (d.total_seconds / NULLIF(bl.avg_downtime, 0)) DESC
        LIMIT 3`,
  };

  return {
    dailyDelta,
    topStations,
    topCategories,
    peakHours,
    oeeDrops,
    nioRateSpikes,
    stationQualityAnomalies,
    qualityDowntimeCorrelation,
  };
}

type QueryResult = { name: string; rows: Record<string, unknown>[]; error?: string };

async function runDiagnosticQueries(latestDate: string, filters: ScanFilters, screwDate?: string): Promise<QueryResult[]> {
  const queries = buildDiagnosticQueries(latestDate, filters, screwDate);
  const results = await Promise.allSettled(
    Object.values(queries).map(async (q) => {
      const client = await getClient();
      try {
        await client.query("SET statement_timeout = '30s'");
        const res = await client.query(q.sql, q.params);
        return { name: q.name, rows: res.rows };
      } catch (error: unknown) {
        return { name: q.name, rows: [], error: error instanceof Error ? error.message : String(error) };
      } finally {
        client.release();
      }
    })
  );

  return results.map((r) =>
    r.status === "fulfilled" ? r.value : { name: "unknown", rows: [], error: String(r.reason) }
  );
}

async function rankIssues(queryResults: QueryResult[], latestDate: string, analysisFrom?: string, analysisTo?: string): Promise<z.infer<typeof IssueSchema>> {
  const model = createModel({ modelName: MODELS.issueRanker });

  const structured = model.withStructuredOutput(IssueSchema);

  const dataContext = queryResults
    .filter((r) => r.rows.length > 0)
    .map((r) => `### ${r.name}\n${JSON.stringify(r.rows, null, 2)}`)
    .join("\n\n");

  if (!dataContext.trim()) {
    return { issues: [] };
  }

  const periodInfo = analysisFrom && analysisTo
    ? `The analysis covers the period ${analysisFrom} to ${analysisTo}.`
    : `The analysis covers the last 7 days up to ${latestDate}.`;

  const prompt = `You are a manufacturing operations issue scanner for car seat production line FW4SFFW4.
Analyze the diagnostic query results below and identify the top production issues.
The latest date with data is ${latestDate}.
${periodInfo}

DIAGNOSTIC DATA:
${dataContext}

RULES:
1. Rank issues by IMPACT: lost cars > deviation from baseline > recurrence > quality anomalies
2. Severity thresholds:
   - critical: delta worse than -100 OR station downtime > 3x baseline OR OEE drop > 15pts OR NIO rate > 2.5x baseline
   - high: delta worse than -60 OR station downtime > 2x baseline OR OEE drop > 10pts OR NIO rate > 2x baseline
   - medium: delta worse than -40 OR station downtime > 1.5x baseline OR OEE drop > 5pts OR NIO rate > 1.5x baseline
   - low: anything notable but within normal range
3. Title: Short, actionable (e.g., "Station 323 downtime spike", "Monday production shortfall", "Quality spike at station 324")
4. metric: The key number (e.g., "142 min", "-107 units", "58.3% OEE", "4.1% NIO rate")
5. metricLabel: What the metric represents (e.g., "Total Downtime", "Production Delta", "OEE", "NIO Rate")
6. deviation: Comparison to baseline (e.g., "2.3x avg", "+45% vs baseline", "-12pts vs avg")
7. description: One sentence explaining why this matters
8. suggestedQuestion: A natural-language question the user could ask to investigate further
9. icon: alert_triangle for critical, trending_down for production drops, clock for downtime, zap for sudden spikes, bar_chart for category issues, wrench for quality/screw issues (NIO rate spikes, station quality anomalies, quality-downtime correlations)
10. Return max 5 issues. If data shows no significant issues, return an empty array.
11. CROSS-DOMAIN CORRELATION: When quality_downtime_correlation data shows days where BOTH NIO rate and downtime are elevated,
    surface this as a HIGH-priority issue. Title format: "Quality-downtime coincidence on {date}".
    The suggestedQuestion should prompt investigating the connection (e.g., "Did screw quality issues at station X cause downtime on {date}?")
12. QUALITY ISSUES: Issues from quality_nio_rate_spikes or station_quality_anomalies should mention the specific NIO rate and how it compares to baseline.
    suggestedQuestion should guide the user toward understanding fault codes and affected checkpoints.
13. ANALYSIS PERIOD: Every issue description MUST include the analysis period in parentheses at the end.
    Examples: "Station 323 caused 142 min of downtime, 2.3x the weekly average (Dec 1–8, 2025)" or "NIO rate spiked to 4.1% across 3 stations (last 7 days)".`;

  try {
    const result = await structured.invoke(prompt);
    return result;
  } catch (err) {
    console.error("[issue-scanner] AI rankIssues call failed:", err instanceof Error ? err.message : err);
    return { issues: [] };
  }
}

type Issue = z.infer<typeof IssueSchema>["issues"][number];

type CacheEntry = {
  timestamp: number;
  results: { en: z.infer<typeof IssueSchema>; de?: z.infer<typeof IssueSchema> };
};

const issueCache = new Map<string, CacheEntry>();
const CACHE_TTL = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 10;

async function translateIssues(issues: Issue[]): Promise<Issue[]> {
  if (issues.length === 0) return [];

  const model = createModel({ modelName: MODELS.issueRanker });
  const structured = model.withStructuredOutput(IssueSchema);

  const issuesJson = JSON.stringify(issues, null, 2);

  const prompt = `You are a professional translator for a German car manufacturing analytics dashboard (production line FW4SFFW4).

Translate the following production issue cards from English to German.

RULES:
1. Translate these fields to natural German: title, description, metricLabel, deviation, suggestedQuestion
2. Keep these fields EXACTLY as-is (do NOT translate): metric, icon, severity
3. Use standard German manufacturing terminology (e.g., "Stillstand" for downtime, "Verfügbarkeit" for availability, "Ausfallzeit" for downtime duration)
4. Keep station numbers, dates, and numeric values unchanged
5. The suggestedQuestion should be a natural German question a production engineer would ask
6. Preserve the JSON array structure exactly

INPUT (English):
${issuesJson}`;

  try {
    const result = await structured.invoke(prompt);
    return result.issues;
  } catch (err) {
    console.warn("[issue-scanner] Translation to German failed, using English fallback:", err instanceof Error ? err.message : err);
    return issues;
  }
}

function buildCacheKey(filters: ScanFilters): string {
  return JSON.stringify({
    p: filters.includePlanned ?? false,
    a: filters.includeAbnehmer ?? true,
    z: filters.includeZubringer ?? true,
    df: filters.dateFrom || "",
    dt: filters.dateTo || "",
  });
}

export async function scanForIssues(inputFilters: ScanFilters = {}, lang: string = "en"): Promise<z.infer<typeof IssueSchema>> {
  const filters = { ...inputFilters };

  if (DEFAULT_WINDOW_DAYS !== null && (filters.dateFrom || filters.dateTo)) {
    const windowRange = await getDefaultDateRange();
    if (filters.dateFrom && filters.dateFrom < windowRange.from) {
      filters.dateFrom = windowRange.from;
    }
    if (filters.dateTo && filters.dateTo > windowRange.to) {
      filters.dateTo = windowRange.to;
    }
  }

  const dates = await getLatestDates();
  const latestDate = dates.downtimeDate;

  if (filters.dateFrom && !filters.dateTo) {
    filters.dateTo = latestDate;
  }
  if (filters.dateTo && !filters.dateFrom) {
    filters.dateFrom = new Date(new Date(filters.dateTo).getTime() - 7 * 86400000).toISOString().slice(0, 10);
  }

  const analysisFrom = filters.dateFrom || new Date(new Date(latestDate).getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const analysisTo = filters.dateTo || latestDate;

  const cacheKey = buildCacheKey({ ...filters, dateFrom: analysisFrom, dateTo: analysisTo });
  const langKey = lang.startsWith("de") ? "de" : "en";

  const cached = issueCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    if (cached.results[langKey]) {
      return cached.results[langKey]!;
    }
    if (langKey === "de" && cached.results.en) {
      const translated = await translateIssues(cached.results.en.issues);
      const entry = issueCache.get(cacheKey);
      if (entry && entry === cached) {
        entry.results.de = { issues: translated };
      }
      return { issues: translated };
    }
  }

  const queryResults = await runDiagnosticQueries(latestDate, filters, dates.screwDate);
  const ranked = await rankIssues(queryResults, latestDate, analysisFrom, analysisTo);

  if (!issueCache.has(cacheKey) && issueCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = issueCache.keys().next().value;
    if (oldestKey) issueCache.delete(oldestKey);
  }

  const newEntry: CacheEntry = {
    timestamp: Date.now(),
    results: { en: ranked },
  };
  issueCache.set(cacheKey, newEntry);

  if (langKey === "de") {
    const translated = await translateIssues(ranked.issues);
    const entry = issueCache.get(cacheKey);
    if (entry && entry === newEntry) {
      entry.results.de = { issues: translated };
    }
    return { issues: translated };
  }

  return ranked;
}
