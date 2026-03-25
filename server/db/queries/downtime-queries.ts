import { query } from "../connection";
import type {
  DowntimeBreakdown,
  DowntimeEvent,
  ReasonTreeNode
} from "@shared/schema";
import type { DowntimeFilters, PlantSummary, ContextSummary } from "../../storage";
import {
  BAND_NAME,
  STATION_RANGE_START,
  STATION_RANGE_END,
  PLANNED_STOP_TYPE,
  CLASSIFICATION_2_ABNEHMER,
  CLASSIFICATION_2_ZUBRINGER,
  NO_STATION,
  extractStationNumber,
  mapStationId,
  matchesStationFilter,
  mapDowntimeRowToEvent,
  getDefaultThroughput
} from "./constants";

export async function getDowntimeEvents(filters: DowntimeFilters): Promise<DowntimeEvent[]> {
  let sql = `
    SELECT * FROM downtime_events 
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

  if (filters.classification2 && filters.classification2.length > 0) {
    sql += ` AND classification_2 = ANY($${paramIndex})`;
    params.push(filters.classification2);
    paramIndex++;
  }

  if (filters.classification3 && filters.classification3.length > 0) {
    sql += ` AND classification_3 = ANY($${paramIndex})`;
    params.push(filters.classification3);
    paramIndex++;
  }

  if (filters.classification4 && filters.classification4.length > 0) {
    sql += ` AND classification_4 = ANY($${paramIndex})`;
    params.push(filters.classification4);
    paramIndex++;
  }

  sql += ` ORDER BY downtime_start DESC`;

  const result = await query(sql, params);
  let events = result.rows.map(mapDowntimeRowToEvent);

  if (filters.stations && filters.stations.length > 0) {
    events = events.filter(dt => matchesStationFilter(dt, filters.stations!));
  }

  return events;
}

export async function getDowntimeBreakdown(filters: DowntimeFilters, date?: string, viewMode?: "daily" | "hourly"): Promise<DowntimeBreakdown[]> {
  const breakdownFromEvents = await getDowntimeBreakdownByType(filters);
  if (breakdownFromEvents.length > 0) {
    return breakdownFromEvents;
  }

  let sql = `
    SELECT 
       SUM(COALESCE(unknown::numeric, 0)) as unknown,
       SUM(COALESCE(small_failures::numeric, 0)) as small_failures,
       SUM(COALESCE(technical_down::numeric, 0)) as technical_down,
       SUM(COALESCE(org_fault::numeric, 0)) as org_fault,
       SUM(COALESCE(quality::numeric, 0)) as quality,
       SUM(COALESCE(run_short::numeric, 0)) as run_short,
       SUM(COALESCE(run_full::numeric, 0)) as run_full,
       SUM(COALESCE(logistics::numeric, 0)) as logistics,
       SUM(COALESCE(cycle_time_variation::numeric, 0)) as cycle_time_variation,
       COUNT(*) as shift_count
     FROM kpi_shift_indicators 
     WHERE kpi_name = $1
  `;
  const params: any[] = [BAND_NAME];
  let paramIndex = 2;

  if (date) {
    sql += ` AND production_day = $${paramIndex}`;
    params.push(date);
    paramIndex++;
  } else {
    sql += ` AND production_day >= $${paramIndex} AND production_day <= $${paramIndex + 1}`;
    params.push(filters.dateRange.from, filters.dateRange.to);
    paramIndex += 2;
  }

  if (filters.shifts && filters.shifts.length > 0) {
    sql += ` AND shift = ANY($${paramIndex})`;
    params.push(filters.shifts);
    paramIndex++;
  }

  const result = await query(sql, params);
  const row = result.rows[0];
  if (!row) return [];

  const lossTotals: Record<string, number> = {
    "Unknown Losses": parseFloat(row.unknown) || 0,
    "Minor Stoppages": parseFloat(row.small_failures) || 0,
    "Technical Failures": parseFloat(row.technical_down) || 0,
    "Organization Faults": parseFloat(row.org_fault) || 0,
    "Quality Issues": parseFloat(row.quality) || 0,
    "Run Short": parseFloat(row.run_short) || 0,
    "Run Full": parseFloat(row.run_full) || 0,
    "Logistics": parseFloat(row.logistics) || 0,
    "Cycle Time Variation": parseFloat(row.cycle_time_variation) || 0,
  };

  const totalLoss = Object.values(lossTotals).reduce((sum, val) => sum + val, 0);
  if (totalLoss === 0) return [];

  const colors: Record<string, string> = {
    "Unknown Losses": "hsl(220, 70%, 55%)",
    "Minor Stoppages": "hsl(210, 100%, 42%)",
    "Technical Failures": "hsl(0, 72%, 51%)",
    "Organization Faults": "hsl(47, 100%, 48%)",
    "Quality Issues": "hsl(171, 100%, 35%)",
    "Run Short": "hsl(282, 68%, 47%)",
    "Run Full": "hsl(340, 65%, 50%)",
    "Logistics": "hsl(150, 60%, 40%)",
    "Cycle Time Variation": "hsl(30, 85%, 50%)",
  };

  return Object.entries(lossTotals)
    .filter(([_, value]) => value > 0)
    .map(([name, value]) => ({
      messageType: name,
      totalDuration: Math.round(value * 60),
      lostCars: Math.round(value * 10) / 10,
      percentage: Math.round((value / totalLoss) * 1000) / 10,
      eventCount: parseInt(row.shift_count) || 0,
      color: colors[name] || "hsl(200, 50%, 50%)",
    }))
    .sort((a, b) => b.lostCars - a.lostCars);
}

export async function getDowntimeBreakdownByType(filters: DowntimeFilters): Promise<DowntimeBreakdown[]> {
  let sql = `
    SELECT 
      downtime_type,
      SUM(COALESCE(downtime_duration, 0)) as total_duration,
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

  if (filters.stations && filters.stations.length > 0) {
    if (filters.stations.includes("NO_STATION")) {
      sql += ` AND (
        production_station IS NULL 
        OR production_station = '' 
        OR NOT (
          production_station ~ '^[0-9]+$' 
          AND production_station::int >= ${STATION_RANGE_START} 
          AND production_station::int <= ${STATION_RANGE_END}
        )
      )`;
    } else {
      sql += ` AND production_station = ANY($${paramIndex})`;
      params.push(filters.stations);
      paramIndex++;
    }
  }

  sql += ` GROUP BY downtime_type ORDER BY total_duration DESC`;

  const result = await query(sql, params);

  const typeColors: Record<string, string> = {
    "Organisation": "hsl(47, 100%, 48%)",
    "Technik": "hsl(0, 72%, 51%)",
    "Kleinausfall": "hsl(210, 100%, 42%)",
    "Qualität": "hsl(171, 100%, 35%)",
    "Materialversorgung": "hsl(150, 60%, 40%)",
    "Unbekannt": "hsl(220, 70%, 55%)",
    "StillstandGesteuert": "hsl(282, 68%, 47%)",
  };

  const totalDuration = result.rows.reduce((sum, row) => sum + (parseInt(row.total_duration) || 0), 0);

  return result.rows.map(row => {
    const duration = parseInt(row.total_duration) || 0;
    const type = row.downtime_type || "Unknown";
    return {
      messageType: type,
      totalDuration: duration,
      lostCars: Math.round(duration / 60 * getDefaultThroughput() * 10) / 10, // duration is seconds, /60 → minutes, * throughput(cars/min)
      percentage: totalDuration > 0 ? Math.round((duration / totalDuration) * 1000) / 10 : 0,
      eventCount: parseInt(row.event_count) || 0,
      color: typeColors[type] || `hsl(${Math.abs(type.charCodeAt(0) * 7) % 360}, 60%, 50%)`,
    };
  });
}

export async function getDowntimeTypes(): Promise<string[]> {
  const result = await query(
    `SELECT DISTINCT downtime_type FROM downtime_events 
     WHERE kpi_name = $1 AND downtime_type IS NOT NULL AND downtime_type != ''
     ORDER BY downtime_type`,
    [BAND_NAME]
  );

  return result.rows.map(row => row.downtime_type);
}

export async function getReasonTree(dayA: string, dayB: string, filters?: { shifts?: number[]; stations?: string[] }): Promise<ReasonTreeNode[]> {
  const buildEventsQuery = (day: string): { sql: string; params: any[] } => {
    let sql = `
      SELECT downtime_type, classification_2, classification_3, classification_4,
             SUM(COALESCE(downtime_duration, 0)) as total_duration,
             COUNT(*) as event_count,
             production_station, shift_number
      FROM downtime_events 
      WHERE kpi_name = $1 AND production_day = $2
    `;
    const params: any[] = [BAND_NAME, day];
    let paramIndex = 3;

    if (filters?.shifts && filters.shifts.length > 0) {
      sql += ` AND shift_number = ANY($${paramIndex})`;
      params.push(filters.shifts);
      paramIndex++;
    }

    sql += ` GROUP BY downtime_type, classification_2, classification_3, classification_4, production_station, shift_number`;
    return { sql, params };
  };

  const queryA = buildEventsQuery(dayA);
  const queryB = buildEventsQuery(dayB);

  const [resultA, resultB] = await Promise.all([
    query(queryA.sql, queryA.params),
    query(queryB.sql, queryB.params)
  ]);

  const filterByStation = (rows: any[]) => {
    if (!filters?.stations || filters.stations.length === 0) return rows;
    return rows.filter(row => {
      const stationNum = extractStationNumber(row.production_station);
      const mappedId = mapStationId(stationNum);
      return filters.stations!.includes(mappedId) || filters.stations!.includes(row.production_station || "");
    });
  };

  const rowsA = filterByStation(resultA.rows);
  const rowsB = filterByStation(resultB.rows);

  const aggregateByLevel = (rows: any[], level: 1 | 2 | 3 | 4) => {
    const map = new Map<string, { duration: number; count: number; parent: string | null }>();

    rows.forEach(row => {
      let key: string | null = null;
      let parent: string | null = null;

      if (level === 1) {
        key = row.downtime_type || "Unknown";
      } else if (level === 2) {
        key = row.classification_2 || null;
        parent = row.downtime_type || "Unknown";
      } else if (level === 3) {
        key = row.classification_3 || null;
        parent = row.classification_2 || null;
      } else if (level === 4) {
        key = row.classification_4 || null;
        parent = row.classification_3 || null;
      }

      if (!key) return;

      const fullKey = parent ? `${parent}::${key}` : key;
      const existing = map.get(fullKey) || { duration: 0, count: 0, parent };
      existing.duration += parseInt(row.total_duration) || 0;
      existing.count += parseInt(row.event_count) || 0;
      map.set(fullKey, existing);
    });

    return map;
  };

  const level1A = aggregateByLevel(rowsA, 1);
  const level1B = aggregateByLevel(rowsB, 1);
  const level2A = aggregateByLevel(rowsA, 2);
  const level2B = aggregateByLevel(rowsB, 2);
  const level3A = aggregateByLevel(rowsA, 3);
  const level3B = aggregateByLevel(rowsB, 3);
  const level4A = aggregateByLevel(rowsA, 4);
  const level4B = aggregateByLevel(rowsB, 4);

  const allLevel1Keys = new Set([...Array.from(level1A.keys()), ...Array.from(level1B.keys())]);

  const buildChildren = (parentKey: string, levelA: Map<string, any>, levelB: Map<string, any>, level: number): ReasonTreeNode[] => {
    const children: ReasonTreeNode[] = [];
    const allKeys = new Set([...Array.from(levelA.keys()), ...Array.from(levelB.keys())]);

    allKeys.forEach(fullKey => {
      const parts = fullKey.split("::");
      const keyParent = parts.length > 1 ? parts[0] : null;
      const name = parts.length > 1 ? parts[1] : parts[0];

      if (keyParent !== parentKey && !(keyParent === null && parentKey === name)) return;

      const dataA = levelA.get(fullKey) || { duration: 0, count: 0 };
      const dataB = levelB.get(fullKey) || { duration: 0, count: 0 };

      const durationA = Math.round(dataA.duration / 60 * 10) / 10;
      const durationB = Math.round(dataB.duration / 60 * 10) / 10;

      children.push({
        id: `${level}-${fullKey}`,
        name,
        level,
        parentId: parentKey,
        durationDayA: durationA,
        durationDayB: durationB,
        delta: durationA - durationB,
        eventCount: dataA.count + dataB.count,
      });
    });

    return children.sort((a, b) => b.delta - a.delta);
  };

  const tree: ReasonTreeNode[] = [];

  allLevel1Keys.forEach(key => {
    const dataA = level1A.get(key) || { duration: 0, count: 0 };
    const dataB = level1B.get(key) || { duration: 0, count: 0 };

    const durationA = Math.round(dataA.duration / 60 * 10) / 10;
    const durationB = Math.round(dataB.duration / 60 * 10) / 10;

    const level2Children = buildChildren(key, level2A, level2B, 2);

    level2Children.forEach(child => {
      child.children = buildChildren(child.name, level3A, level3B, 3);
      child.children.forEach(grandchild => {
        grandchild.children = buildChildren(grandchild.name, level4A, level4B, 4);
      });
    });

    tree.push({
      id: `1-${key}`,
      name: key,
      level: 1,
      parentId: null,
      durationDayA: durationA,
      durationDayB: durationB,
      delta: durationA - durationB,
      eventCount: dataA.count + dataB.count,
      children: level2Children,
    });
  });

  return tree.sort((a, b) => b.delta - a.delta);
}

export async function getClassificationBreakdown(
  filters: DowntimeFilters, 
  parentType: string, 
  level: 1 | 2 | 3,
  ancestors?: {
    downtimeType?: string;
    classification2?: string;
    classification3?: string;
  }
): Promise<Array<{
  name: string;
  durationHours: number;
  percentage: number;
  eventCount: number;
  color: string;
}>> {
  let sql = `
    SELECT 
      CASE 
        WHEN $4 = 1 THEN classification_2
        WHEN $4 = 2 THEN classification_3
        WHEN $4 = 3 THEN classification_4
      END as classification_value,
      SUM(COALESCE(downtime_duration, 0)) as total_duration,
      COUNT(*) as event_count
    FROM downtime_events 
    WHERE kpi_name = $1 
      AND production_day >= $2 AND production_day <= $3
  `;
  const params: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to, level];
  let paramIndex = 5;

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

  if (level === 1) {
    const dtType = ancestors?.downtimeType || parentType;
    sql += ` AND downtime_type = $${paramIndex}`;
    params.push(dtType);
    paramIndex++;
  } else if (level === 2) {
    if (ancestors?.downtimeType) {
      sql += ` AND downtime_type = $${paramIndex}`;
      params.push(ancestors.downtimeType);
      paramIndex++;
    }
    const class2 = ancestors?.classification2 || parentType;
    sql += ` AND classification_2 = $${paramIndex}`;
    params.push(class2);
    paramIndex++;
  } else if (level === 3) {
    if (ancestors?.downtimeType) {
      sql += ` AND downtime_type = $${paramIndex}`;
      params.push(ancestors.downtimeType);
      paramIndex++;
    }
    if (ancestors?.classification2) {
      sql += ` AND classification_2 = $${paramIndex}`;
      params.push(ancestors.classification2);
      paramIndex++;
    }
    const class3 = ancestors?.classification3 || parentType;
    sql += ` AND classification_3 = $${paramIndex}`;
    params.push(class3);
    paramIndex++;
  }

  if (filters.stations && filters.stations.length > 0) {
    if (filters.stations.includes("NO_STATION")) {
      sql += ` AND (
        production_station IS NULL 
        OR production_station = '' 
        OR NOT (
          production_station ~ '^[0-9]+$' 
          AND production_station::int >= ${STATION_RANGE_START} 
          AND production_station::int <= ${STATION_RANGE_END}
        )
      )`;
    } else {
      sql += ` AND production_station = ANY($${paramIndex})`;
      params.push(filters.stations);
      paramIndex++;
    }
  }

  sql += ` GROUP BY 1`;

  const result = await query(sql, params);
  
  const filteredRows = result.rows.filter(row => 
    row.classification_value && 
    row.classification_value.trim() !== '' &&
    row.classification_value.toLowerCase() !== 'null'
  );

  const totalDuration = filteredRows.reduce((sum, row) => sum + (parseInt(row.total_duration) || 0), 0);

  const typeColors: Record<string, string> = {
    "Organisation": "hsl(24, 75%, 50%)",
    "Technik": "hsl(0, 70%, 50%)",
    "Kleinausfall": "hsl(45, 80%, 55%)",
    "Qualität": "hsl(280, 60%, 55%)",
    "Materialversorgung": "hsl(200, 60%, 50%)",
    "Unbekannt": "hsl(220, 10%, 50%)",
  };

  return filteredRows.map(row => {
    const name = row.classification_value || "Unknown";
    const duration = parseInt(row.total_duration) || 0;
    return {
      name,
      durationHours: Math.round((duration / 3600) * 100) / 100,
      percentage: totalDuration > 0 ? Math.round((duration / totalDuration) * 1000) / 10 : 0,
      eventCount: parseInt(row.event_count) || 0,
      color: typeColors[name] || `hsl(${Math.abs(name.charCodeAt(0) * 7) % 360}, 60%, 50%)`,
    };
  }).sort((a, b) => b.durationHours - a.durationHours);
}

export async function getContextSummary(events: DowntimeEvent[], filters: DowntimeFilters): Promise<ContextSummary> {
  if (filters.hours && filters.hours.length > 0) {
    const filteredEvents = events.filter(dt => {
      if (!dt.downtimeStartDatetime) return false;
      try {
        const hour = new Date(dt.downtimeStartDatetime).getHours();
        return filters.hours!.includes(hour);
      } catch {
        return false;
      }
    });
    return buildContextSummary(filteredEvents);
  }

  return buildContextSummary(events);
}

export function buildContextSummary(events: DowntimeEvent[]): ContextSummary {
  const typeColors: Record<string, string> = {
    "Organisation": "hsl(47, 100%, 48%)",
    "Technik": "hsl(0, 72%, 51%)",
    "Kleinausfall": "hsl(210, 100%, 42%)",
    "Qualität": "hsl(171, 100%, 35%)",
    "Materialversorgung": "hsl(150, 60%, 40%)",
    "Unbekannt": "hsl(220, 70%, 55%)",
    "StillstandGesteuert": "hsl(282, 68%, 47%)",
  };

  const typeMap = new Map<string, { durationSeconds: number; count: number }>();
  const hourMap = new Map<number, { durationSeconds: number; count: number }>();
  const stationMap = new Map<string, number>();
  let totalDurationSeconds = 0;

  for (let h = 0; h < 24; h++) {
    hourMap.set(h, { durationSeconds: 0, count: 0 });
  }

  events.forEach(dt => {
    const duration = dt.downtimeDuration || 0;
    totalDurationSeconds += duration;

    const type = dt.downtimeType || "Unbekannt";
    const typeData = typeMap.get(type) || { durationSeconds: 0, count: 0 };
    typeData.durationSeconds += duration;
    typeData.count += 1;
    typeMap.set(type, typeData);

    if (dt.downtimeStartDatetime) {
      try {
        const date = new Date(dt.downtimeStartDatetime);
        const hour = date.getHours();
        const hourData = hourMap.get(hour) || { durationSeconds: 0, count: 0 };
        hourData.durationSeconds += duration;
        hourData.count += 1;
        hourMap.set(hour, hourData);
      } catch {}
    }

    const stationNum = extractStationNumber(dt.productionStation);
    const stationId = mapStationId(stationNum);
    if (stationId !== NO_STATION) {
      stationMap.set(stationId, (stationMap.get(stationId) || 0) + duration);
    }
  });

  const totalDurationHours = totalDurationSeconds / 3600;

  const downtimeByType: ContextSummary['downtimeByType'] = [];
  typeMap.forEach((data, type) => {
    const durationHours = data.durationSeconds / 3600;
    downtimeByType.push({
      type,
      durationHours: Math.round(durationHours * 100) / 100,
      percentage: totalDurationSeconds > 0 
        ? Math.round((data.durationSeconds / totalDurationSeconds) * 1000) / 10 
        : 0,
      color: typeColors[type] || "hsl(200, 50%, 50%)",
    });
  });
  downtimeByType.sort((a, b) => b.durationHours - a.durationHours);

  const hourlyDistribution: ContextSummary['hourlyDistribution'] = [];
  for (let h = 0; h < 24; h++) {
    const data = hourMap.get(h) || { durationSeconds: 0, count: 0 };
    hourlyDistribution.push({
      hour: h,
      durationMinutes: Math.round(data.durationSeconds / 60 * 10) / 10,
      eventCount: data.count,
    });
  }

  let dominantDriver = { name: "Unknown", share: 0 };
  downtimeByType.forEach(item => {
    if (item.percentage > dominantDriver.share) {
      dominantDriver = { name: item.type, share: item.percentage };
    }
  });

  let mainStation = { id: "Unknown", share: 0 };
  stationMap.forEach((durationSec, id) => {
    const share = totalDurationSeconds > 0 
      ? Math.round((durationSec / totalDurationSeconds) * 1000) / 10 
      : 0;
    if (share > mainStation.share) {
      mainStation = { id, share };
    }
  });

  let peakWindow = { hour: "00:00", share: 0 };
  hourlyDistribution.forEach(item => {
    const shareDenom = totalDurationSeconds > 0 ? totalDurationSeconds / 60 : 1;
    const share = totalDurationSeconds > 0 
      ? Math.round((item.durationMinutes / shareDenom) * 1000) / 10 
      : 0;
    if (share > peakWindow.share) {
      peakWindow = { 
        hour: item.hour.toString().padStart(2, '0') + ':00', 
        share 
      };
    }
  });

  return {
    downtimeByType,
    hourlyDistribution,
    summary: {
      dominantDriver,
      mainStation,
      peakWindow,
      totalDowntimeHours: Math.round(totalDurationHours * 100) / 100,
      eventCount: events.length,
    },
  };
}

export async function getPlantSummary(filters: DowntimeFilters): Promise<PlantSummary> {
  const kpiSql = `
    SELECT 
      SUM(COALESCE(plan::numeric, 0)) as total_plan,
      SUM(COALESCE(actual::numeric, 0)) as total_actual,
      AVG(COALESCE(availability::numeric, 0)) as avg_availability
    FROM kpi_shift_indicators 
    WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
  `;
  const kpiParams: any[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to];

  let downtimeSql = `
    SELECT 
      SUM(COALESCE(downtime_duration, 0)) as total_downtime,
      COUNT(*) as event_count
    FROM downtime_events 
    WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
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

  const [kpiResult, downtimeResult] = await Promise.all([
    query(kpiSql, kpiParams),
    query(downtimeSql, downtimeParams)
  ]);

  const kpiRow = kpiResult.rows[0];
  const downtimeRow = downtimeResult.rows[0];

  const planned = Math.round(parseFloat(kpiRow?.total_plan) || 0);
  const actual = Math.round(parseFloat(kpiRow?.total_actual) || 0);

  return {
    planned,
    actual,
    delta: actual - planned,
    availability: Math.round((parseFloat(kpiRow?.avg_availability) || 0) * 10) / 10,
    totalDowntimeMinutes: Math.round((parseInt(downtimeRow?.total_downtime) || 0) / 60),
    eventCount: parseInt(downtimeRow?.event_count) || 0,
  };
}
