import { getConfig } from "../../config";

export interface ScorecardQueryResult {
  name: string;
  rows: Record<string, unknown>[];
  error?: string;
}

export interface ScorecardResult {
  headline: { value: string; label: string };
  status: "good" | "warning" | "critical";
  subMetric?: string;
  columnHeaders?: string[];
  rows?: { label: string; columns: string[] }[];
  tags?: string[];
}

export interface ScorecardConfig {
  id: string;
  title: string;
  dataProduct: string;
  icon: string;
  buildQueries: (dates: LatestDates) => Array<{ name: string; sql: string; params: (string | number)[] }>;
  buildResult: (queryResults: ScorecardQueryResult[], dates: LatestDates) => ScorecardResult | null;
  questionTemplate: string;
  skillId?: string;
}

export interface LatestDates {
  kpi: string;
  downtime: string;
  screw: string;
  orders: string;
  faults: string;
}

export interface ScorecardResponse {
  id: string;
  title: string;
  dataProduct: string;
  icon: string;
  result: ScorecardResult;
  question: string;
  skillId?: string;
}

function s(): string {
  return getConfig().agentDataSchema;
}

function computeStatus(todayValue: number, baselineValue: number, lowerIsBetter: boolean): "good" | "warning" | "critical" {
  if (baselineValue === 0) return "good";
  const ratio = lowerIsBetter
    ? todayValue / baselineValue
    : baselineValue / todayValue;
  if (ratio > 2) return "critical";
  if (ratio > 1.3) return "warning";
  return "good";
}

function formatNumber(n: number, decimals = 1): string {
  return Number(n).toFixed(decimals);
}

function formatDate(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function priorDate(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function injectTemplate(template: string, data: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(data)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, "g"), value);
  }
  return result;
}

// ---------------------------------------------------------------------------
// 1. Screws NIO-Rate
// ---------------------------------------------------------------------------

const screwsNioRate: ScorecardConfig = {
  id: "screws-nio-rate",
  title: "Nio-Rate Verschraubung",
  dataProduct: "screws",
  icon: "wrench",
  skillId: "screw-quality-deep-dive",
  questionTemplate:
    "On {date}, the NIO-Rate for Verschraubung H46 is {nioRate}%. Top 3 stations: {stations}. Top NIO codes: {nioCodes}. Analyze the screw quality situation — identify root causes, shift patterns, and 5-day trends for these stations.",

  buildQueries: (dates) => [
    {
      name: "overall_nio",
      sql: `SELECT
              COUNT(*) as total,
              COUNT(*) FILTER (WHERE conclusion = 'NIO') as nio_count,
              ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
            FROM ${s()}.screw_measurements
            WHERE measurement_date::date = $1`,
      params: [dates.screw],
    },
    {
      name: "overall_nio_yesterday",
      sql: `SELECT
              ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
            FROM ${s()}.screw_measurements
            WHERE measurement_date::date = $1::date - INTERVAL '1 day'`,
      params: [dates.screw],
    },
    {
      name: "station_nio",
      sql: `WITH today AS (
              SELECT unnest(stations) as station_id,
                ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
              FROM ${s()}.screw_measurements
              WHERE measurement_date::date = $1
              GROUP BY unnest(stations)
              HAVING COUNT(*) > 50
            ),
            yesterday AS (
              SELECT unnest(stations) as station_id,
                ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
              FROM ${s()}.screw_measurements
              WHERE measurement_date::date = $2::date - INTERVAL '1 day'
              GROUP BY unnest(stations)
              HAVING COUNT(*) > 50
            ),
            fiveday AS (
              SELECT unnest(stations) as station_id,
                ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
              FROM ${s()}.screw_measurements
              WHERE measurement_date::date > $3::date - INTERVAL '5 days'
                AND measurement_date::date <= $4
              GROUP BY unnest(stations)
              HAVING COUNT(*) > 50
            )
            SELECT t.station_id,
                   COALESCE(t.nio_rate, 0) as today_nio,
                   COALESCE(y.nio_rate, 0) as yesterday_nio,
                   COALESCE(f.nio_rate, 0) as fiveday_nio
            FROM today t
            LEFT JOIN yesterday y ON t.station_id = y.station_id
            LEFT JOIN fiveday f ON t.station_id = f.station_id
            ORDER BY t.nio_rate DESC
            LIMIT 3`,
      params: [dates.screw, dates.screw, dates.screw, dates.screw],
    },
    {
      name: "top_nio_codes",
      sql: `SELECT fault_code, COUNT(*) as cnt
            FROM ${s()}.screw_measurements
            WHERE conclusion = 'NIO'
              AND fault_code IS NOT NULL
              AND measurement_date::date = $1
            GROUP BY fault_code
            ORDER BY cnt DESC
            LIMIT 5`,
      params: [dates.screw],
    },
  ],

  buildResult: (results, dates) => {
    const overall = results.find((r) => r.name === "overall_nio");
    const yesterday = results.find((r) => r.name === "overall_nio_yesterday");
    const stationData = results.find((r) => r.name === "station_nio");
    const nioCodes = results.find((r) => r.name === "top_nio_codes");

    if (!overall || overall.rows.length === 0) return null;

    const nioRate = Number(overall.rows[0].nio_rate) || 0;
    const yesterdayRate = Number(yesterday?.rows[0]?.nio_rate) || 0;
    const fiveDayRate = stationData?.rows.length
      ? Number(stationData.rows[0].fiveday_nio) || 0
      : 0;

    const rows = (stationData?.rows || []).map((r) => ({
      label: `Station ${r.station_id}`,
      columns: [
        formatNumber(Number(r.today_nio)),
        formatNumber(Number(r.yesterday_nio)),
        formatNumber(Number(r.fiveday_nio)),
      ],
    }));

    const tags = (nioCodes?.rows || []).map((r) => String(r.fault_code));

    const subMetric = yesterdayRate > 0
      ? `${nioRate > yesterdayRate ? "+" : ""}${formatNumber(nioRate - yesterdayRate)} vs ${formatDate(priorDate(dates.screw))}`
      : undefined;

    return {
      headline: { value: `${formatNumber(nioRate, 2)}%`, label: `NIO-Rate H46 · ${formatDate(dates.screw)}` },
      status: computeStatus(nioRate, fiveDayRate || yesterdayRate || nioRate, true),
      subMetric,
      columnHeaders: [formatDate(dates.screw), formatDate(priorDate(dates.screw)), "5-Day"],
      rows: rows.length > 0 ? rows : undefined,
      tags: tags.length > 0 ? tags : undefined,
    };
  },
};

// ---------------------------------------------------------------------------
// 2. Orders Overview
// ---------------------------------------------------------------------------

const ordersOverview: ScorecardConfig = {
  id: "orders-overview",
  title: "Orders Overview",
  dataProduct: "orders",
  icon: "package",
  skillId: "orders-deep-dive",
  questionTemplate:
    "On {date}, the order volume is {totalOrders} ({trend}). Top vehicle types: {vehicleTypes}. Analyze the production order situation — identify any anomalies in vehicle mix, completion rates, and trends.",

  buildQueries: (dates) => [
    {
      name: "orders_today",
      sql: `SELECT COUNT(*) as total
            FROM ${s()}.orders_data
            WHERE hall46_entry_datetime::date = $1`,
      params: [dates.orders],
    },
    {
      name: "orders_yesterday",
      sql: `SELECT COUNT(*) as total
            FROM ${s()}.orders_data
            WHERE hall46_entry_datetime::date = $1::date - INTERVAL '1 day'`,
      params: [dates.orders],
    },
    {
      name: "orders_fiveday",
      sql: `SELECT ROUND(AVG(daily_count)::numeric, 0) as avg_daily
            FROM (
              SELECT hall46_entry_datetime::date as day, COUNT(*) as daily_count
              FROM ${s()}.orders_data
              WHERE hall46_entry_datetime::date > $1::date - INTERVAL '5 days'
                AND hall46_entry_datetime::date <= $2
              GROUP BY hall46_entry_datetime::date
            ) d`,
      params: [dates.orders, dates.orders],
    },
    {
      name: "top_vehicle_types",
      sql: `SELECT COALESCE(sales_comm, 'Unknown') as vehicle_type, COUNT(*) as cnt
            FROM ${s()}.orders_data
            WHERE hall46_entry_datetime::date = $1
            GROUP BY sales_comm
            ORDER BY cnt DESC
            LIMIT 3`,
      params: [dates.orders],
    },
  ],

  buildResult: (results, dates) => {
    const today = results.find((r) => r.name === "orders_today");
    const yesterday = results.find((r) => r.name === "orders_yesterday");
    const fiveday = results.find((r) => r.name === "orders_fiveday");
    const vehicleTypes = results.find((r) => r.name === "top_vehicle_types");

    if (!today || today.rows.length === 0) return null;

    const totalToday = Number(today.rows[0].total) || 0;
    const totalYesterday = Number(yesterday?.rows[0]?.total) || 0;
    const avgFiveDay = Number(fiveday?.rows[0]?.avg_daily) || 0;

    const delta = totalYesterday > 0 ? totalToday - totalYesterday : 0;
    const subMetric = totalYesterday > 0
      ? `${delta >= 0 ? "+" : ""}${delta} vs ${formatDate(priorDate(dates.orders))}`
      : undefined;

    const rows = (vehicleTypes?.rows || []).map((r) => ({
      label: String(r.vehicle_type),
      columns: [String(r.cnt)],
    }));

    const tags = (vehicleTypes?.rows || []).map((r) => String(r.vehicle_type));

    return {
      headline: { value: totalToday.toLocaleString(), label: `Orders · ${formatDate(dates.orders)}` },
      status: computeStatus(totalToday, avgFiveDay || totalToday, false),
      subMetric,
      rows: rows.length > 0 ? rows : undefined,
      tags: tags.length > 0 ? tags : undefined,
    };
  },
};

// ---------------------------------------------------------------------------
// 3. Faults Summary
// ---------------------------------------------------------------------------

const faultsSummary: ScorecardConfig = {
  id: "faults-summary",
  title: "Faults Summary",
  dataProduct: "faults",
  icon: "alert-triangle",
  skillId: "faults-deep-dive",
  questionTemplate:
    "On {date}, the fault count is {totalFaults} ({trend}). Top fault types: {faultTypes}. Top cost centers: {costCenters}. Analyze the fault situation — identify patterns, rework rates, and correlations with production volumes.",

  buildQueries: (dates) => [
    {
      name: "faults_today",
      sql: `SELECT COUNT(*) as total
            FROM ${s()}.faults_data
            WHERE s_input_timestamp::date = $1`,
      params: [dates.faults],
    },
    {
      name: "faults_yesterday",
      sql: `SELECT COUNT(*) as total
            FROM ${s()}.faults_data
            WHERE s_input_timestamp::date = $1::date - INTERVAL '1 day'`,
      params: [dates.faults],
    },
    {
      name: "faults_fiveday",
      sql: `SELECT ROUND(AVG(daily_count)::numeric, 0) as avg_daily
            FROM (
              SELECT s_input_timestamp::date as day, COUNT(*) as daily_count
              FROM ${s()}.faults_data
              WHERE s_input_timestamp::date > $1::date - INTERVAL '5 days'
                AND s_input_timestamp::date <= $2
              GROUP BY s_input_timestamp::date
            ) d`,
      params: [dates.faults, dates.faults],
    },
    {
      name: "top_fault_types",
      sql: `SELECT COALESCE(s_fault_type, 'Unknown') as fault_type,
                   COALESCE(s_fault_type_desc_en, s_fault_type) as fault_desc,
                   COUNT(*) as cnt
            FROM ${s()}.faults_data
            WHERE s_input_timestamp::date = $1
              AND s_fault_type IS NOT NULL
            GROUP BY s_fault_type, s_fault_type_desc_en
            ORDER BY cnt DESC
            LIMIT 3`,
      params: [dates.faults],
    },
    {
      name: "top_cost_centers",
      sql: `SELECT s_costcenter, COUNT(*) as cnt
            FROM ${s()}.faults_data
            WHERE s_input_timestamp::date = $1
              AND s_costcenter IS NOT NULL
            GROUP BY s_costcenter
            ORDER BY cnt DESC
            LIMIT 3`,
      params: [dates.faults],
    },
  ],

  buildResult: (results, dates) => {
    const today = results.find((r) => r.name === "faults_today");
    const yesterday = results.find((r) => r.name === "faults_yesterday");
    const fiveday = results.find((r) => r.name === "faults_fiveday");
    const faultTypes = results.find((r) => r.name === "top_fault_types");
    const costCenters = results.find((r) => r.name === "top_cost_centers");

    if (!today || today.rows.length === 0) return null;

    const totalToday = Number(today.rows[0].total) || 0;
    const totalYesterday = Number(yesterday?.rows[0]?.total) || 0;
    const avgFiveDay = Number(fiveday?.rows[0]?.avg_daily) || 0;

    const delta = totalYesterday > 0 ? totalToday - totalYesterday : 0;
    const subMetric = totalYesterday > 0
      ? `${delta >= 0 ? "+" : ""}${delta} vs ${formatDate(priorDate(dates.faults))}`
      : undefined;

    const rows = (faultTypes?.rows || []).map((r) => ({
      label: String(r.fault_desc || r.fault_type),
      columns: [String(r.cnt)],
    }));

    const tags = (costCenters?.rows || []).map((r) => String(r.s_costcenter));

    return {
      headline: { value: totalToday.toLocaleString(), label: `Faults · ${formatDate(dates.faults)}` },
      status: computeStatus(totalToday, avgFiveDay || totalYesterday || totalToday, true),
      subMetric,
      rows: rows.length > 0 ? rows : undefined,
      tags: tags.length > 0 ? tags : undefined,
    };
  },
};

// ---------------------------------------------------------------------------
// 4. Downtime Overview
// ---------------------------------------------------------------------------

const downtimeOverview: ScorecardConfig = {
  id: "downtime-overview",
  title: "Downtime Overview",
  dataProduct: "downtime",
  icon: "clock",
  skillId: "downtime-deep-dive",
  questionTemplate:
    "On {date}, total downtime is {totalMinutes} minutes ({trend}). Top stations: {stations}. Top categories: {categories}. Analyze the downtime situation — identify root causes, station patterns, and category breakdown.",

  buildQueries: (dates) => [
    {
      name: "downtime_today",
      sql: `SELECT ROUND(SUM(downtime_duration)::numeric, 1) as total_seconds,
                   ROUND(SUM(downtime_duration) / 60.0, 1) as total_minutes,
                   COUNT(*) as event_count
            FROM ${s()}.downtime_events
            WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
              AND production_day = $1`,
      params: [dates.downtime],
    },
    {
      name: "downtime_baseline",
      sql: `SELECT ROUND(AVG(daily_minutes)::numeric, 1) as avg_minutes
            FROM (
              SELECT production_day,
                     ROUND(SUM(downtime_duration) / 60.0, 1) as daily_minutes
              FROM ${s()}.downtime_events
              WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
                AND production_day >= $1::date - INTERVAL '7 days'
                AND production_day < $2
              GROUP BY production_day
            ) d`,
      params: [dates.downtime, dates.downtime],
    },
    {
      name: "top_stations",
      sql: `SELECT production_station,
                   ROUND(SUM(downtime_duration) / 60.0, 1) as total_minutes,
                   COUNT(*) as event_count
            FROM ${s()}.downtime_events
            WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
              AND production_day = $1
              AND production_station IS NOT NULL
            GROUP BY production_station
            ORDER BY total_minutes DESC
            LIMIT 3`,
      params: [dates.downtime],
    },
    {
      name: "top_categories",
      sql: `SELECT COALESCE(classification_2, 'Unclassified') as category,
                   ROUND(SUM(downtime_duration) / 60.0, 1) as total_minutes,
                   COUNT(*) as event_count
            FROM ${s()}.downtime_events
            WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0
              AND production_day = $1
            GROUP BY classification_2
            ORDER BY total_minutes DESC
            LIMIT 3`,
      params: [dates.downtime],
    },
  ],

  buildResult: (results, dates) => {
    const today = results.find((r) => r.name === "downtime_today");
    const baseline = results.find((r) => r.name === "downtime_baseline");
    const stations = results.find((r) => r.name === "top_stations");
    const categories = results.find((r) => r.name === "top_categories");

    if (!today || today.rows.length === 0) return null;

    const totalMinutes = Number(today.rows[0].total_minutes) || 0;
    const avgMinutes = Number(baseline?.rows[0]?.avg_minutes) || 0;

    const ratio = avgMinutes > 0 ? (totalMinutes / avgMinutes) : 1;
    const subMetric = avgMinutes > 0
      ? `${formatNumber(ratio, 1)}x 7-day avg`
      : undefined;

    const rows = (stations?.rows || []).map((r) => ({
      label: `Station ${r.production_station}`,
      columns: [`${r.total_minutes} min`, `${r.event_count} events`],
    }));

    const tags = (categories?.rows || []).map((r) => String(r.category));

    return {
      headline: { value: `${formatNumber(totalMinutes, 0)} min`, label: `Downtime · ${formatDate(dates.downtime)}` },
      status: computeStatus(totalMinutes, avgMinutes || totalMinutes, true),
      subMetric,
      rows: rows.length > 0 ? rows : undefined,
      tags: tags.length > 0 ? tags : undefined,
    };
  },
};

// ---------------------------------------------------------------------------
// 5. KPI / OEE Summary
// ---------------------------------------------------------------------------

const kpiOeeSummary: ScorecardConfig = {
  id: "kpi-oee-summary",
  title: "KPI / OEE Summary",
  dataProduct: "kpi",
  icon: "gauge",
  skillId: "kpi-deep-dive",
  questionTemplate:
    "On {date}, OEE is {oee}% with availability at {availability}%. Actual vs plan delta: {delta}. Worst shift: Shift {worstShift} with {shiftDelta} delta. Analyze the KPI situation — identify the main loss drivers and shift performance gaps.",

  buildQueries: (dates) => [
    {
      name: "kpi_today",
      sql: `SELECT ROUND(AVG(CAST(oee AS NUMERIC))::numeric, 1) as avg_oee,
                   ROUND(AVG(CAST(availability AS NUMERIC))::numeric, 1) as avg_avail,
                   SUM(CAST(actual AS NUMERIC)) as total_actual,
                   SUM(CAST(plan AS NUMERIC)) as total_plan,
                   SUM(CAST(delta AS NUMERIC)) as total_delta
            FROM ${s()}.kpi_shift_indicators
            WHERE kpi_name = 'FW4SFFW4' AND shift != 0
              AND production_day = $1`,
      params: [dates.kpi],
    },
    {
      name: "kpi_per_shift",
      sql: `SELECT shift,
                   CAST(actual AS NUMERIC) as actual,
                   CAST(plan AS NUMERIC) as plan,
                   CAST(delta AS NUMERIC) as delta,
                   ROUND(CAST(oee AS NUMERIC)::numeric, 1) as oee
            FROM ${s()}.kpi_shift_indicators
            WHERE kpi_name = 'FW4SFFW4' AND shift != 0
              AND production_day = $1
            ORDER BY shift`,
      params: [dates.kpi],
    },
    {
      name: "kpi_fiveday",
      sql: `SELECT ROUND(AVG(CAST(oee AS NUMERIC))::numeric, 1) as avg_oee,
                   ROUND(AVG(CAST(availability AS NUMERIC))::numeric, 1) as avg_avail
            FROM ${s()}.kpi_shift_indicators
            WHERE kpi_name = 'FW4SFFW4' AND shift != 0
              AND production_day > $1::date - INTERVAL '5 days'
              AND production_day <= $2`,
      params: [dates.kpi, dates.kpi],
    },
  ],

  buildResult: (results, dates) => {
    const today = results.find((r) => r.name === "kpi_today");
    const perShift = results.find((r) => r.name === "kpi_per_shift");
    const fiveday = results.find((r) => r.name === "kpi_fiveday");

    if (!today || today.rows.length === 0) return null;

    const oee = Number(today.rows[0].avg_oee) || 0;
    const availability = Number(today.rows[0].avg_avail) || 0;
    const totalDelta = Number(today.rows[0].total_delta) || 0;
    const fiveDayOee = Number(fiveday?.rows[0]?.avg_oee) || 0;

    const subMetric = `Availability ${formatNumber(availability)}%`;

    const rows = (perShift?.rows || []).map((r) => ({
      label: `Shift ${r.shift}`,
      columns: [
        `${Number(r.actual)}`,
        `${Number(r.plan)}`,
        `${Number(r.delta) >= 0 ? "+" : ""}${Number(r.delta)}`,
      ],
    }));

    return {
      headline: { value: `${formatNumber(oee)}%`, label: `OEE · ${formatDate(dates.kpi)}` },
      status: computeStatus(oee, fiveDayOee || oee, false),
      subMetric,
      rows: rows.length > 0 ? rows : undefined,
    };
  },
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const SCORECARD_CONFIGS: ScorecardConfig[] = [
  screwsNioRate,
  ordersOverview,
  faultsSummary,
  downtimeOverview,
  kpiOeeSummary,
];

export { injectTemplate };
