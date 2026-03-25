import { query } from "../connection";
import type {
  KpiIndicator,
  LossCategory,
  ProductionSummary,
  TrendDataPoint,
  ShiftSummary,
  OeeCategory,
  DateRange,
  CalendarDay,
  StoryLadder,
  DowntimeEvent,
  CoverageMetrics
} from "@shared/schema";
import type { DowntimeFilters } from "../../storage";
import {
  BAND_NAME,
  STATION_RANGE_START,
  STATION_RANGE_END,
  PLANNED_STOP_TYPE,
  CLASSIFICATION_2_ABNEHMER,
  CLASSIFICATION_2_ZUBRINGER,
  DEFAULT_WINDOW_DAYS,
  NO_STATION,
  toDateString,
  mapKpiRowToIndicator,
  extractStationNumber,
  mapStationId,
  calculateThroughputFromKpi,
  getDefaultThroughput
} from "./constants";

export async function getAvailableDateRanges(): Promise<{
  kpi: { from: string; to: string } | null;
  downtime: { from: string; to: string } | null;
  recommended: { from: string; to: string };
  windowDays: number | null;
}> {
  const kpiResult = await query<{ min_date: string; max_date: string }>(
    `SELECT MIN(production_day)::text as min_date, MAX(production_day)::text as max_date 
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND (COALESCE(actual::numeric, 0) > 0 OR COALESCE(plan::numeric, 0) > 0)`,
    [BAND_NAME]
  );
  
  const kpiRange = kpiResult.rows[0]?.min_date && kpiResult.rows[0]?.max_date
    ? { from: kpiResult.rows[0].min_date, to: kpiResult.rows[0].max_date }
    : null;

  const downtimeResult = await query<{ min_date: string; max_date: string }>(
    `SELECT MIN(production_day)::text as min_date, MAX(production_day)::text as max_date 
     FROM downtime_events 
     WHERE kpi_name = $1`,
    [BAND_NAME]
  );
  
  const downtimeRange = downtimeResult.rows[0]?.min_date && downtimeResult.rows[0]?.max_date
    ? { from: downtimeResult.rows[0].min_date, to: downtimeResult.rows[0].max_date }
    : null;

  const fullRange = kpiRange || downtimeRange || { from: "2025-11-27", to: "2025-12-08" };
  let recommended: { from: string; to: string };

  if (DEFAULT_WINDOW_DAYS !== null) {
    const latestDate = new Date(`${fullRange.to}T00:00:00Z`);
    const windowStart = new Date(latestDate);
    windowStart.setUTCDate(windowStart.getUTCDate() - DEFAULT_WINDOW_DAYS);
    const windowFromStr = windowStart.toISOString().split("T")[0];
    recommended = {
      from: fullRange.from < windowFromStr ? windowFromStr : fullRange.from,
      to: fullRange.to,
    };
  } else {
    recommended = { ...fullRange };
  }

  return { kpi: kpiRange, downtime: downtimeRange, recommended, windowDays: DEFAULT_WINDOW_DAYS };
}

export async function getKpiIndicators(dateRange: DateRange): Promise<KpiIndicator[]> {
  const result = await query(
    `SELECT * FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
     ORDER BY production_day, shift`,
    [BAND_NAME, dateRange.from, dateRange.to]
  );
  
  return result.rows.map(mapKpiRowToIndicator);
}

export async function getProductionSummary(dateRange: DateRange): Promise<ProductionSummary | null> {
  const result = await query(
    `SELECT 
       SUM(COALESCE(plan::numeric, 0)) as total_plan,
       SUM(COALESCE(actual::numeric, 0)) as total_actual,
       AVG(COALESCE(availability::numeric, 0)) as avg_availability,
       AVG(COALESCE(oee::numeric, 0)) as avg_oee
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3`,
    [BAND_NAME, dateRange.from, dateRange.to]
  );
  
  const row = result.rows[0];
  if (!row || (parseFloat(row.total_plan) === 0 && parseFloat(row.total_actual) === 0)) {
    return null;
  }

  const planned = parseFloat(row.total_plan) || 0;
  const actual = parseFloat(row.total_actual) || 0;
  const delta = actual - planned;
  const deltaPercentage = planned > 0 ? (delta / planned) * 100 : 0;

  return {
    planned: Math.round(planned),
    actual: Math.round(actual),
    delta: Math.round(delta),
    deltaPercentage: Math.round(deltaPercentage * 10) / 10,
    availability: Math.round((parseFloat(row.avg_availability) || 0) * 10) / 10,
    oee: row.avg_oee ? Math.round(parseFloat(row.avg_oee) * 10) / 10 : null,
    period: `${dateRange.from} to ${dateRange.to}`,
  };
}

export async function getTrendData(dateRange: DateRange): Promise<TrendDataPoint[]> {
  const result = await query(
    `SELECT 
       production_day,
       SUM(COALESCE(plan::numeric, 0)) as total_plan,
       SUM(COALESCE(actual::numeric, 0)) as total_actual
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
     GROUP BY production_day
     ORDER BY production_day`,
    [BAND_NAME, dateRange.from, dateRange.to]
  );

  return result.rows.map(row => ({
    date: toDateString(row.production_day),
    planned: Math.round(parseFloat(row.total_plan) || 0),
    actual: Math.round(parseFloat(row.total_actual) || 0),
    delta: Math.round((parseFloat(row.total_actual) || 0) - (parseFloat(row.total_plan) || 0)),
  }));
}

export async function getShiftSummaries(dateRange: DateRange): Promise<ShiftSummary[]> {
  const result = await query(
    `SELECT * FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3 AND shift > 0
     ORDER BY production_day DESC, shift`,
    [BAND_NAME, dateRange.from, dateRange.to]
  );

  return result.rows.map(row => ({
    productionDay: toDateString(row.production_day),
    shift: parseInt(row.shift) || 0,
    actual: Math.round(parseFloat(row.actual) || 0),
    plan: Math.round(parseFloat(row.plan) || 0),
    delta: Math.round(parseFloat(row.delta) || 0),
    availability: Math.round((parseFloat(row.availability) || 0) * 10) / 10,
    technicalDown: Math.round((parseFloat(row.technical_down) || 0) * 10) / 10,
    orgFault: Math.round((parseFloat(row.org_fault) || 0) * 10) / 10,
    smallFailures: Math.round((parseFloat(row.small_failures) || 0) * 10) / 10,
    quality: Math.round((parseFloat(row.quality) || 0) * 10) / 10,
    runShort: Math.round((parseFloat(row.run_short) || 0) * 10) / 10,
    runFull: Math.round((parseFloat(row.run_full) || 0) * 10) / 10,
    logistics: Math.round((parseFloat(row.logistics) || 0) * 10) / 10,
    unknown: Math.round((parseFloat(row.unknown) || 0) * 10) / 10,
    lossesTotal: Math.round((parseFloat(row.losses_total) || 0) * 10) / 10,
  }));
}

export async function getAvailableShifts(dateRange: DateRange): Promise<number[]> {
  const [kpiResult, downtimeResult] = await Promise.all([
    query(
      `SELECT DISTINCT shift FROM kpi_shift_indicators 
       WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3 AND shift > 0
       ORDER BY shift`,
      [BAND_NAME, dateRange.from, dateRange.to]
    ),
    query(
      `SELECT DISTINCT shift_number FROM downtime_events 
       WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3 AND shift_number > 0
       ORDER BY shift_number`,
      [BAND_NAME, dateRange.from, dateRange.to]
    )
  ]);

  const shifts = new Set<number>();
  kpiResult.rows.forEach(row => shifts.add(parseInt(row.shift)));
  downtimeResult.rows.forEach(row => shifts.add(parseInt(row.shift_number)));

  return Array.from(shifts).sort((a, b) => a - b);
}

export async function getLossCategories(dateRange: DateRange): Promise<LossCategory[]> {
  const result = await query(
    `SELECT 
       SUM(COALESCE(unknown::numeric, 0)) as unknown,
       SUM(COALESCE(small_failures::numeric, 0)) as small_failures,
       SUM(COALESCE(technical_down::numeric, 0)) as technical_down,
       SUM(COALESCE(org_fault::numeric, 0)) as org_fault,
       SUM(COALESCE(quality::numeric, 0)) as quality,
       SUM(COALESCE(run_short::numeric, 0)) as run_short,
       SUM(COALESCE(run_full::numeric, 0)) as run_full,
       SUM(COALESCE(logistics::numeric, 0)) as logistics
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3`,
    [BAND_NAME, dateRange.from, dateRange.to]
  );
  
  const row = result.rows[0];
  if (!row) return [];

  const categories: Array<{ id: OeeCategory; name: string; value: number; color: string }> = [
    { id: "equipmentFailures", name: "Technical Failures", value: parseFloat(row.technical_down) || 0, color: "hsl(0, 72%, 51%)" },
    { id: "setupAdjustments", name: "Organization", value: parseFloat(row.org_fault) || 0, color: "hsl(47, 100%, 48%)" },
    { id: "minorStops", name: "Minor Stops", value: parseFloat(row.small_failures) || 0, color: "hsl(210, 100%, 42%)" },
    { id: "reducedSpeed", name: "Run Short", value: parseFloat(row.run_short) || 0, color: "hsl(282, 68%, 47%)" },
    { id: "processDefects", name: "Quality", value: parseFloat(row.quality) || 0, color: "hsl(171, 100%, 35%)" },
    { id: "startupRejects", name: "Unknown", value: parseFloat(row.unknown) || 0, color: "hsl(220, 70%, 55%)" },
  ];

  const total = categories.reduce((sum, cat) => sum + cat.value, 0);

  return categories
    .filter(cat => cat.value > 0)
    .map(cat => ({
      id: cat.id,
      name: cat.name,
      description: `${cat.name} losses`,
      category: cat.id,
      value: Math.round(cat.value * 10) / 10,
      percentage: total > 0 ? Math.round((cat.value / total) * 1000) / 10 : 0,
      color: cat.color,
      trend: null,
    }))
    .sort((a, b) => b.value - a.value);
}

export async function getLossCategoryById(category: OeeCategory, dateRange: DateRange): Promise<LossCategory | null> {
  const categories = await getLossCategories(dateRange);
  return categories.find(c => c.category === category) || null;
}

export async function getCalendarHeatmap(filters: DowntimeFilters): Promise<CalendarDay[]> {
  const kpiResult = await query(
    `SELECT 
       production_day,
       SUM(COALESCE(actual::numeric, 0)) as total_actual,
       SUM(COALESCE(plan::numeric, 0)) as total_plan,
       SUM(COALESCE(delta::numeric, 0)) as total_delta,
       AVG(COALESCE(availability::numeric, 0)) as avg_availability
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
     ${filters.shifts && filters.shifts.length > 0 ? 'AND shift = ANY($4)' : ''}
     GROUP BY production_day`,
    filters.shifts && filters.shifts.length > 0
      ? [BAND_NAME, filters.dateRange.from, filters.dateRange.to, filters.shifts]
      : [BAND_NAME, filters.dateRange.from, filters.dateRange.to]
  );

  const throughputMap = calculateThroughputFromKpi(
    (await query(
      `SELECT production_day, shift, COALESCE(plan::numeric, 0) as plan
       FROM kpi_shift_indicators 
       WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3`,
      [BAND_NAME, filters.dateRange.from, filters.dateRange.to]
    )).rows.map(r => ({
      productionDay: r.production_day,
      shift: parseInt(r.shift),
      plan: parseFloat(r.plan) || 0,
    }))
  );

  let downtimeSql = `
    SELECT 
      production_day,
      SUM(COALESCE(downtime_duration, 0)) as total_downtime,
      COUNT(*) as event_count,
      shift_number
    FROM downtime_events 
    WHERE kpi_name = $1 
      AND production_day >= $2 AND production_day <= $3
  `;
  const downtimeParams: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to];
  let paramIndex = 4;

  if (!filters.includePlanned) {
    downtimeSql += ` AND downtime_type != $${paramIndex}`;
    downtimeParams.push(PLANNED_STOP_TYPE);
    paramIndex++;
  }

  if (filters.includeAbnehmer === false) {
    downtimeSql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    downtimeParams.push(CLASSIFICATION_2_ABNEHMER);
    paramIndex++;
  }
  if (filters.includeZubringer === false) {
    downtimeSql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    downtimeParams.push(CLASSIFICATION_2_ZUBRINGER);
    paramIndex++;
  }

  if (filters.shifts && filters.shifts.length > 0) {
    downtimeSql += ` AND shift_number = ANY($${paramIndex})`;
    downtimeParams.push(filters.shifts);
    paramIndex++;
  }

  if (filters.downtimeTypes && filters.downtimeTypes.length > 0) {
    downtimeSql += ` AND downtime_type = ANY($${paramIndex})`;
    downtimeParams.push(filters.downtimeTypes);
    paramIndex++;
  }

  downtimeSql += ` GROUP BY production_day, shift_number`;

  const downtimeResult = await query(downtimeSql, downtimeParams);

  const dailyKpi = new Map<string, { actual: number; plan: number; delta: number; availability: number }>();
  kpiResult.rows.forEach(row => {
    const dateStr = toDateString(row.production_day);
    dailyKpi.set(dateStr, {
      actual: Math.round(parseFloat(row.total_actual) || 0),
      plan: Math.round(parseFloat(row.total_plan) || 0),
      delta: Math.round(parseFloat(row.total_delta) || 0),
      availability: Math.round((parseFloat(row.avg_availability) || 0) * 10) / 10,
    });
  });

  const dailyDowntime = new Map<string, { seconds: number; lostCars: number; count: number }>();
  downtimeResult.rows.forEach(row => {
    const day = toDateString(row.production_day);
    const existing = dailyDowntime.get(day) || { seconds: 0, lostCars: 0, count: 0 };

    const durationSeconds = parseInt(row.total_downtime) || 0;
    const throughputKey = `${day}-${row.shift_number}`;
    const throughput = throughputMap.get(throughputKey) || getDefaultThroughput();
    const lostCars = (durationSeconds / 60) * throughput;

    existing.seconds += durationSeconds;
    existing.lostCars += lostCars;
    existing.count += parseInt(row.event_count) || 0;
    dailyDowntime.set(day, existing);
  });

  const allDays = new Set([...Array.from(dailyKpi.keys()), ...Array.from(dailyDowntime.keys())]);
  const results: CalendarDay[] = [];

  allDays.forEach(date => {
    const kpi = dailyKpi.get(date) || { actual: 0, plan: 0, delta: 0, availability: 0 };
    const downtime = dailyDowntime.get(date) || { seconds: 0, lostCars: 0, count: 0 };

    results.push({
      date,
      actual: kpi.actual,
      plan: kpi.plan,
      delta: kpi.delta,
      availability: kpi.availability,
      downtimeMinutes: Math.round(downtime.seconds / 60 * 10) / 10,
      lostCars: Math.round(downtime.lostCars * 10) / 10,
      eventCount: downtime.count
    });
  });

  return results.sort((a, b) => a.date.localeCompare(b.date));
}

export async function getStoryLadder(events: DowntimeEvent[], filters: DowntimeFilters): Promise<StoryLadder> {
  const kpiResult = await query(
    `SELECT production_day, shift, COALESCE(plan::numeric, 0) as plan
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3`,
    [BAND_NAME, filters.dateRange.from, filters.dateRange.to]
  );

  const throughputMap = calculateThroughputFromKpi(
    kpiResult.rows.map(r => ({
      productionDay: r.production_day,
      shift: parseInt(r.shift),
      plan: parseFloat(r.plan) || 0,
    }))
  );

  let totalLostCars = 0;
  const typeMap = new Map<string, number>();
  const stationMap = new Map<string, number>();
  const hourMap = new Map<string, number>();

  events.forEach(dt => {
    const durationSeconds = dt.downtimeDuration || 0;
    const throughputKey = `${dt.productionDay}-${dt.shiftNumber}`;
    const throughput = throughputMap.get(throughputKey) || getDefaultThroughput();
    const lostCars = (durationSeconds / 60) * throughput;

    totalLostCars += lostCars;

    const type = dt.downtimeType || "Unknown";
    typeMap.set(type, (typeMap.get(type) || 0) + lostCars);

    const stationNum = extractStationNumber(dt.productionStation);
    const stationId = mapStationId(stationNum);
    if (stationId !== NO_STATION) {
      stationMap.set(stationId, (stationMap.get(stationId) || 0) + lostCars);
    }

    if (dt.downtimeStartDatetime) {
      try {
        const date = new Date(dt.downtimeStartDatetime);
        const hour = date.getHours().toString().padStart(2, '0') + ':00';
        hourMap.set(hour, (hourMap.get(hour) || 0) + lostCars);
      } catch {}
    }
  });

  let dominantType = { name: "Unknown", duration: 0, share: 0 };
  typeMap.forEach((lostCars, name) => {
    if (lostCars > dominantType.duration) {
      dominantType = {
        name,
        duration: Math.round(lostCars * 10) / 10,
        share: totalLostCars > 0 ? Math.round((lostCars / totalLostCars) * 1000) / 10 : 0
      };
    }
  });

  let mainStation = { id: "Unknown", duration: 0, share: 0 };
  stationMap.forEach((lostCars, id) => {
    if (lostCars > mainStation.duration) {
      mainStation = {
        id,
        duration: Math.round(lostCars * 10) / 10,
        share: totalLostCars > 0 ? Math.round((lostCars / totalLostCars) * 1000) / 10 : 0
      };
    }
  });

  let peakWindow: StoryLadder['peakWindow'] = { type: 'hour', value: "Unknown", duration: 0, share: 0 };
  hourMap.forEach((lostCars, hour) => {
    if (lostCars > peakWindow.duration) {
      peakWindow = {
        type: 'hour',
        value: hour,
        duration: Math.round(lostCars * 10) / 10,
        share: totalLostCars > 0 ? Math.round((lostCars / totalLostCars) * 1000) / 10 : 0
      };
    }
  });

  const eventsWithClassification = events.filter(dt => 
    dt.classification2 || dt.classification3 || dt.classification4
  ).length;
  const confidence = events.length > 0 ? Math.round((eventsWithClassification / events.length) * 100) / 100 : 0;

  return {
    dominantType,
    mainStation,
    peakWindow,
    confidence,
    totalDowntime: Math.round(totalLostCars * 10) / 10
  };
}

export async function getCoverageMetrics(): Promise<CoverageMetrics> {
  const [kpiResult, downtimeResult, gapsResult] = await Promise.all([
    query(
      `SELECT MIN(production_day)::text as min_date, MAX(production_day)::text as max_date 
       FROM kpi_shift_indicators WHERE kpi_name = $1`,
      [BAND_NAME]
    ),
    query(
      `SELECT MIN(production_day)::text as min_date, MAX(production_day)::text as max_date 
       FROM downtime_events WHERE kpi_name = $1`,
      [BAND_NAME]
    ),
    query(
      `SELECT 
         COUNT(*) FILTER (WHERE production_station IS NULL OR production_station = '') as missing_station,
         COUNT(*) FILTER (WHERE 
           production_station IS NOT NULL AND production_station != '' AND
           NOT (production_station ~ '^[0-9]+$' AND production_station::int >= $2 AND production_station::int <= $3)
         ) as outside_scope,
         COUNT(*) FILTER (WHERE downtime_type IS NULL OR downtime_type = '') as missing_type,
         COUNT(*) FILTER (WHERE downtime_type = $4) as planned_stops,
         COUNT(*) as total
       FROM downtime_events WHERE kpi_name = $1`,
      [BAND_NAME, STATION_RANGE_START, STATION_RANGE_END, PLANNED_STOP_TYPE]
    )
  ]);

  const kpiRange = kpiResult.rows[0]?.min_date && kpiResult.rows[0]?.max_date
    ? { from: kpiResult.rows[0].min_date, to: kpiResult.rows[0].max_date }
    : null;

  const downtimeRange = downtimeResult.rows[0]?.min_date && downtimeResult.rows[0]?.max_date
    ? { from: downtimeResult.rows[0].min_date, to: downtimeResult.rows[0].max_date }
    : null;

  let overlap: { from: string; to: string } | null = null;
  if (kpiRange && downtimeRange) {
    const overlapFrom = kpiRange.from > downtimeRange.from ? kpiRange.from : downtimeRange.from;
    const overlapTo = kpiRange.to < downtimeRange.to ? kpiRange.to : downtimeRange.to;
    if (overlapFrom <= overlapTo) {
      overlap = { from: overlapFrom, to: overlapTo };
    }
  }

  const gaps = gapsResult.rows[0];
  const total = parseInt(gaps?.total) || 1;

  return {
    kpi: kpiRange,
    downtime: downtimeRange,
    overlap,
    gaps: {
      missingStation: Math.round((parseInt(gaps?.missing_station) || 0) / total * 1000) / 10,
      outsideScope: Math.round((parseInt(gaps?.outside_scope) || 0) / total * 1000) / 10,
      missingType: Math.round((parseInt(gaps?.missing_type) || 0) / total * 1000) / 10,
      plannedStops: Math.round((parseInt(gaps?.planned_stops) || 0) / total * 1000) / 10
    }
  };
}
