import { query } from "../connection";
import type {
  StationData,
  TrendDataPoint,
  DateRange
} from "@shared/schema";
import type { DowntimeFilters, StationLossData } from "../../storage";
import {
  BAND_NAME,
  PLANNED_STOP_TYPE,
  CLASSIFICATION_2_ABNEHMER,
  CLASSIFICATION_2_ZUBRINGER,
  NO_STATION,
  extractStationNumber,
  mapStationId,
  toDateString,
  getDefaultThroughput
} from "./constants";

export async function getAllStationsWithLosses(filters: DowntimeFilters): Promise<StationData[]> {
  let sql = `
    SELECT 
      production_station,
      SUM(COALESCE(downtime_duration, 0)) as total_duration,
      COUNT(*) as event_count,
      downtime_type
    FROM downtime_events 
    WHERE kpi_name = $1 
      AND production_day >= $2 AND production_day <= $3
  `;
  const params: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to];
  let paramIndex = 4;

  if (!filters.includePlanned) {
    sql += ` AND downtime_type != $${paramIndex}`;
    params.push(PLANNED_STOP_TYPE);
    paramIndex++;
  }

  if (filters.includeAbnehmer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ABNEHMER);
    paramIndex++;
  }
  if (filters.includeZubringer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ZUBRINGER);
    paramIndex++;
  }

  if (filters.shifts && filters.shifts.length > 0) {
    sql += ` AND shift_number = ANY($${paramIndex})`;
    params.push(filters.shifts);
    paramIndex++;
  }

  if (filters.downtimeTypes && filters.downtimeTypes.length > 0) {
    sql += ` AND downtime_type = ANY($${paramIndex})`;
    params.push(filters.downtimeTypes);
    paramIndex++;
  }

  sql += ` GROUP BY production_station, downtime_type ORDER BY total_duration DESC`;

  const result = await query(sql, params);

  const stationMap = new Map<string, { 
    totalDuration: number; 
    eventCount: number; 
    downtimeTypes: Record<string, number>;
    topReason: string;
    topReasonDuration: number;
  }>();

  result.rows.forEach(row => {
    const stationNum = extractStationNumber(row.production_station);
    const stationId = mapStationId(stationNum);
    const duration = parseInt(row.total_duration) || 0;
    const type: string = row.downtime_type || "Unknown";

    const existing = stationMap.get(stationId) || { 
      totalDuration: 0, 
      eventCount: 0, 
      downtimeTypes: {} as Record<string, number>,
      topReason: type,
      topReasonDuration: 0
    };
    
    existing.totalDuration += duration;
    existing.eventCount += parseInt(row.event_count) || 0;
    existing.downtimeTypes[type] = (existing.downtimeTypes[type] || 0) + duration;
    
    if (duration > existing.topReasonDuration) {
      existing.topReason = type;
      existing.topReasonDuration = duration;
    }
    
    stationMap.set(stationId, existing);
  });

  const totalDuration = Array.from(stationMap.values()).reduce((sum, s) => sum + s.totalDuration, 0);

  const stations: StationData[] = [];
  stationMap.forEach((data, stationId) => {
    stations.push({
      id: stationId,
      name: stationId === NO_STATION ? "Unassigned" : `Station ${stationId}`,
      area: "FW4",
      lossValue: Math.round(data.totalDuration / 3600 * 10) / 10,
      lossPercentage: totalDuration > 0 ? Math.round((data.totalDuration / totalDuration) * 1000) / 10 : 0,
      availability: 0,
      performance: null,
      quality: null,
      eventCount: data.eventCount,
      topReason: data.topReason,
      downtimeTypes: data.downtimeTypes,
    });
  });

  return stations.sort((a, b) => b.lossValue - a.lossValue);
}

export async function getStationById(stationId: string, filters: DowntimeFilters): Promise<StationData | null> {
  const stations = await getAllStationsWithLosses(filters);
  return stations.find(s => s.id === stationId) || null;
}

export async function getTrendDataFiltered(filters: DowntimeFilters, getTrendDataFn: (dateRange: DateRange) => Promise<TrendDataPoint[]>): Promise<TrendDataPoint[]> {
  if (!filters.stations || filters.stations.length === 0) {
    return getTrendDataFn(filters.dateRange);
  }

  let sql = `
    SELECT 
      production_day,
      SUM(COALESCE(downtime_duration, 0)) as total_downtime,
      COUNT(*) as event_count
    FROM downtime_events 
    WHERE kpi_name = $1 
      AND production_day >= $2 AND production_day <= $3
  `;
  const params: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to];
  let paramIndex = 4;

  if (!filters.includePlanned) {
    sql += ` AND downtime_type != $${paramIndex}`;
    params.push(PLANNED_STOP_TYPE);
    paramIndex++;
  }

  if (filters.includeAbnehmer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ABNEHMER);
    paramIndex++;
  }
  if (filters.includeZubringer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ZUBRINGER);
    paramIndex++;
  }

  if (filters.shifts && filters.shifts.length > 0) {
    sql += ` AND shift_number = ANY($${paramIndex})`;
    params.push(filters.shifts);
    paramIndex++;
  }

  if (filters.downtimeTypes && filters.downtimeTypes.length > 0) {
    sql += ` AND downtime_type = ANY($${paramIndex})`;
    params.push(filters.downtimeTypes);
    paramIndex++;
  }

  sql += ` GROUP BY production_day ORDER BY production_day`;

  const downtimeResult = await query(sql, params);

  const kpiResult = await query(
    `SELECT 
       production_day,
       SUM(COALESCE(plan::numeric, 0)) as total_plan,
       SUM(COALESCE(actual::numeric, 0)) as total_actual
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
     GROUP BY production_day`,
    [BAND_NAME, filters.dateRange.from, filters.dateRange.to]
  );

  const kpiByDay = new Map<string, { planned: number; actual: number }>();
  kpiResult.rows.forEach(row => {
    kpiByDay.set(toDateString(row.production_day), {
      planned: parseFloat(row.total_plan) || 0,
      actual: parseFloat(row.total_actual) || 0,
    });
  });

  const stationSet = new Set(filters.stations);
  
  return downtimeResult.rows
    .filter(row => {
      return true;
    })
    .map(row => {
      const dateStr = toDateString(row.production_day);
      const kpiDay = kpiByDay.get(dateStr);
      const lostCars = Math.round((parseInt(row.total_downtime) || 0) / 3600);
      return {
        date: dateStr,
        planned: kpiDay?.planned || 0,
        actual: kpiDay?.actual || 0,
        delta: lostCars > 0 ? lostCars : parseInt(row.event_count) || 0,
      };
    });
}

export async function getStationLossesFromDowntime(filters: DowntimeFilters): Promise<StationLossData[]> {
  let sql = `
    SELECT 
      production_station,
      SUM(COALESCE(downtime_duration, 0)) as total_duration,
      COUNT(*) as event_count,
      downtime_type
    FROM downtime_events 
    WHERE kpi_name = $1 
      AND production_day >= $2 AND production_day <= $3
  `;
  const params: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to];
  let paramIndex = 4;

  if (!filters.includePlanned) {
    sql += ` AND downtime_type != $${paramIndex}`;
    params.push(PLANNED_STOP_TYPE);
    paramIndex++;
  }

  if (filters.includeAbnehmer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ABNEHMER);
    paramIndex++;
  }
  if (filters.includeZubringer === false) {
    sql += ` AND (classification_2 IS NULL OR classification_2 != $${paramIndex})`;
    params.push(CLASSIFICATION_2_ZUBRINGER);
    paramIndex++;
  }

  if (filters.shifts && filters.shifts.length > 0) {
    sql += ` AND shift_number = ANY($${paramIndex})`;
    params.push(filters.shifts);
    paramIndex++;
  }

  if (filters.downtimeTypes && filters.downtimeTypes.length > 0) {
    sql += ` AND downtime_type = ANY($${paramIndex})`;
    params.push(filters.downtimeTypes);
    paramIndex++;
  }

  sql += ` GROUP BY production_station, downtime_type`;

  const result = await query(sql, params);

  const stationMap = new Map<string, StationLossData>();

  result.rows.forEach(row => {
    const stationNum = extractStationNumber(row.production_station);
    const stationId = mapStationId(stationNum);
    const duration = parseInt(row.total_duration) || 0;
    const type: string = row.downtime_type || "Unknown";
    const eventCount = parseInt(row.event_count) || 0;

    const existing = stationMap.get(stationId) || {
      stationId,
      totalDuration: 0,
      eventCount: 0,
      topReason: type,
      lostCars: 0,
      downtimeTypes: {} as Record<string, number>,
    };

    existing.totalDuration += duration;
    existing.eventCount += eventCount;
    existing.downtimeTypes[type] = (existing.downtimeTypes[type] || 0) + duration;

    const currentTopDuration = existing.downtimeTypes[existing.topReason] || 0;
    if (duration > currentTopDuration) {
      existing.topReason = type;
    }

    existing.lostCars = Math.round((existing.totalDuration / 60) * getDefaultThroughput() * 10) / 10;

    stationMap.set(stationId, existing);
  });

  if (filters.stations && filters.stations.length > 0) {
    const filtered: StationLossData[] = [];
    stationMap.forEach((data, stationId) => {
      if (filters.stations!.includes(stationId)) {
        filtered.push(data);
      }
    });
    return filtered.sort((a, b) => b.totalDuration - a.totalDuration);
  }

  return Array.from(stationMap.values()).sort((a, b) => b.totalDuration - a.totalDuration);
}
