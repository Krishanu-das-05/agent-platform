import { getClient, query } from "../../db/connection";
import { getConfig } from "../../config";
import {
  SCORECARD_CONFIGS,
  injectTemplate,
  type ScorecardQueryResult,
  type ScorecardResponse,
  type LatestDates,
} from "./scorecard-config";

const CACHE_TTL = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 10;
const QUERY_TIMEOUT = "30s";

interface CacheEntry {
  timestamp: number;
  scorecards: ScorecardResponse[];
}

const scorecardCache = new Map<string, CacheEntry>();

async function getLatestDates(): Promise<LatestDates> {
  const schema = getConfig().agentDataSchema;
  const [kpiRes, dtRes, screwRes, ordersRes, faultsRes] = await Promise.all([
    query<{ d: string }>(`SELECT MAX(production_day)::text as d FROM ${schema}.kpi_shift_indicators WHERE kpi_name='FW4SFFW4' AND shift != 0`).catch(() => ({ rows: [] as { d: string }[] })),
    query<{ d: string }>(`SELECT MAX(production_day)::text as d FROM ${schema}.downtime_events WHERE kpi_name='FW4SFFW4' AND shift_number != 0`).catch(() => ({ rows: [] as { d: string }[] })),
    query<{ d: string }>(`SELECT MAX(measurement_date::date)::text as d FROM ${schema}.screw_measurements`).catch(() => ({ rows: [] as { d: string }[] })),
    query<{ d: string }>(`SELECT MAX(hall46_entry_datetime::date)::text as d FROM ${schema}.orders_data`).catch(() => ({ rows: [] as { d: string }[] })),
    query<{ d: string }>(`SELECT MAX(s_input_timestamp::date)::text as d FROM ${schema}.faults_data`).catch(() => ({ rows: [] as { d: string }[] })),
  ]);

  const fallback = new Date().toISOString().slice(0, 10);
  return {
    kpi: kpiRes.rows[0]?.d || fallback,
    downtime: dtRes.rows[0]?.d || fallback,
    screw: screwRes.rows[0]?.d || fallback,
    orders: ordersRes.rows[0]?.d || fallback,
    faults: faultsRes.rows[0]?.d || fallback,
  };
}

async function runScorecardQueries(
  queries: Array<{ name: string; sql: string; params: (string | number)[] }>
): Promise<ScorecardQueryResult[]> {
  const results = await Promise.allSettled(
    queries.map(async (q) => {
      const client = await getClient();
      try {
        await client.query("SET statement_timeout = '30s'");
        const res = await client.query(q.sql, q.params);
        return { name: q.name, rows: res.rows as Record<string, unknown>[] };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[scorecard-scanner] Query "${q.name}" failed: ${msg}`);
        return { name: q.name, rows: [] as Record<string, unknown>[], error: msg };
      } finally {
        client.release();
      }
    })
  );

  return results.map((r) =>
    r.status === "fulfilled"
      ? r.value
      : { name: "unknown", rows: [], error: String(r.reason) }
  );
}

function buildQuestion(config: typeof SCORECARD_CONFIGS[number], result: NonNullable<ReturnType<typeof SCORECARD_CONFIGS[number]["buildResult"]>>, dates: LatestDates): string {
  const data: Record<string, string> = {};

  const dateMap: Record<string, string> = {
    screws: dates.screw,
    orders: dates.orders,
    faults: dates.faults,
    downtime: dates.downtime,
    kpi: dates.kpi,
  };
  data.date = dateMap[config.dataProduct] || dates.kpi;

  data.nioRate = result.headline.value.replace("%", "");
  data.totalOrders = result.headline.value;
  data.totalFaults = result.headline.value;
  data.totalMinutes = result.headline.value.replace(" min", "");
  data.oee = result.headline.value.replace("%", "");
  data.availability = result.subMetric?.match(/[\d.]+/)?.[0] || "N/A";
  data.delta = result.subMetric || "N/A";
  data.trend = result.subMetric || "comparable";

  if (result.rows && result.rows.length > 0) {
    data.stations = result.rows.map((r) => `${r.label} (${r.columns[0]})`).join(", ");
    data.vehicleTypes = result.rows.map((r) => `${r.label} (${r.columns[0]})`).join(", ");
    data.faultTypes = result.rows.map((r) => `${r.label} (${r.columns[0]})`).join(", ");
    data.categories = result.rows.map((r) => `${r.label} (${r.columns[0]})`).join(", ");

    const worstShiftRow = result.rows.reduce((worst, r) => {
      const delta = parseFloat(r.columns[2]?.replace(/[^-\d.]/g, "") || "0");
      const worstDelta = parseFloat(worst.columns[2]?.replace(/[^-\d.]/g, "") || "0");
      return delta < worstDelta ? r : worst;
    }, result.rows[0]);
    data.worstShift = worstShiftRow.label.replace("Shift ", "");
    data.shiftDelta = worstShiftRow.columns[2] || "N/A";
  } else {
    data.stations = "N/A";
    data.vehicleTypes = "N/A";
    data.faultTypes = "N/A";
    data.categories = "N/A";
    data.costCenters = "N/A";
    data.worstShift = "N/A";
    data.shiftDelta = "N/A";
  }

  if (result.tags && result.tags.length > 0) {
    data.nioCodes = result.tags.join(", ");
    data.costCenters = result.tags.join(", ");
  } else {
    data.nioCodes = "N/A";
    if (!data.costCenters) data.costCenters = "N/A";
  }

  let question = injectTemplate(config.questionTemplate, data);
  if (config.skillId) {
    question = `[skill: ${config.skillId}] ${question}`;
  }
  return question;
}

async function fetchScorecards(): Promise<ScorecardResponse[]> {
  const dates = await getLatestDates();
  console.log(`[scorecard-scanner] Latest dates: kpi=${dates.kpi}, downtime=${dates.downtime}, screw=${dates.screw}, orders=${dates.orders}, faults=${dates.faults}`);

  const results = await Promise.allSettled(
    SCORECARD_CONFIGS.map(async (config) => {
      const queries = config.buildQueries(dates);
      const queryResults = await runScorecardQueries(queries);
      const result = config.buildResult(queryResults, dates);
      if (!result) return null;
      const question = buildQuestion(config, result, dates);
      return {
        id: config.id,
        title: config.title,
        dataProduct: config.dataProduct,
        icon: config.icon,
        result,
        question,
        skillId: config.skillId,
      } as ScorecardResponse;
    })
  );

  const scorecards: ScorecardResponse[] = [];
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      scorecards.push(r.value);
    } else if (r.status === "rejected") {
      console.error(`[scorecard-scanner] Failed to build scorecard:`, r.reason);
    }
  }

  console.log(`[scorecard-scanner] Built ${scorecards.length} of ${SCORECARD_CONFIGS.length} scorecards`);
  return scorecards;
}

export async function getScorecards(): Promise<ScorecardResponse[]> {
  const cacheKey = "default";
  const cached = scorecardCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    console.log(`[scorecard-scanner] Cache hit (age ${Math.round((Date.now() - cached.timestamp) / 1000)}s)`);
    return cached.scorecards;
  }

  const scorecards = await fetchScorecards();

  if (scorecardCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = scorecardCache.keys().next().value;
    if (oldestKey) scorecardCache.delete(oldestKey);
  }

  scorecardCache.set(cacheKey, { timestamp: Date.now(), scorecards });
  return scorecards;
}
