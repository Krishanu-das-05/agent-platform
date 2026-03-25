import { STATION_RANGE_START, STATION_RANGE_END, NO_STATION, SHIFT_DURATION_MINUTES, PLANNED_STOP_TYPE } from "./constants";
import type { DateRange, DowntimeEvent } from "@shared/schema";

export function isInDateRange(dateStr: string, range: DateRange): boolean {
  if (!dateStr) return false;
  const date = dateStr.split("T")[0];
  return date >= range.from && date <= range.to;
}

export function extractStationNumber(str: string | null): number | null {
  if (!str || str === "null" || str === "undefined") return null;
  const directNum = parseInt(str, 10);
  if (!isNaN(directNum) && directNum >= 300 && directNum <= 400) {
    return directNum;
  }
  const match = str.match(/\b(3[0-9][0-9])\b/);
  if (match) {
    return parseInt(match[1]);
  }
  return null;
}

export function isStationInScope(stationNum: number | null): boolean {
  if (stationNum === null) return false;
  return stationNum >= STATION_RANGE_START && stationNum <= STATION_RANGE_END;
}

export function mapStationId(stationNum: number | null): string {
  if (stationNum === null) return NO_STATION;
  if (isStationInScope(stationNum)) {
    return stationNum.toString();
  }
  return NO_STATION;
}

export function calculateThroughputFromKpi(kpiRows: Array<{ productionDay: string; shift: number; plan: number }>): Map<string, number> {
  const throughputMap = new Map<string, number>();
  kpiRows.forEach(kpi => {
    const key = `${kpi.productionDay}-${kpi.shift}`;
    const throughput = kpi.plan > 0 ? kpi.plan / SHIFT_DURATION_MINUTES : 0.5;
    throughputMap.set(key, throughput);
  });
  return throughputMap;
}

export function getDefaultThroughput(): number {
  return 0.5;
}

export function filterPlannedStops(events: DowntimeEvent[], includePlanned: boolean | undefined): DowntimeEvent[] {
  if (includePlanned === true) return events;
  return events.filter(dt => dt.downtimeType !== PLANNED_STOP_TYPE);
}

export function matchesStationFilter(event: DowntimeEvent, stations: string[]): boolean {
  const stationNum = extractStationNumber(event.productionStation);
  const mappedId = mapStationId(stationNum);
  if (stations.includes("NO_STATION")) {
    return mappedId === NO_STATION;
  }
  return stations.includes(mappedId) || stations.includes(event.productionStation || "");
}
