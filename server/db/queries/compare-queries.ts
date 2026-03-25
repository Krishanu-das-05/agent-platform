import type {
  DateRange,
  DowntimeEvent,
  ProductionSummary,
  CompareResult
} from "@shared/schema";
import type { DowntimeFilters } from "../../storage";
import {
  NO_STATION,
  extractStationNumber,
  mapStationId
} from "./constants";

export async function getCompareData(
  periodA: DateRange, 
  periodB: DateRange,
  summaryA: ProductionSummary | null,
  summaryB: ProductionSummary | null,
  eventsA: DowntimeEvent[],
  eventsB: DowntimeEvent[]
): Promise<CompareResult> {
  const kpiA = summaryA || {
    planned: 0,
    actual: 0,
    delta: 0,
    deltaPercentage: 0,
    availability: 0,
    oee: null,
    period: `${periodA.from} to ${periodA.to}`
  };

  const kpiB = summaryB || {
    planned: 0,
    actual: 0,
    delta: 0,
    deltaPercentage: 0,
    availability: 0,
    oee: null,
    period: `${periodB.from} to ${periodB.to}`
  };

  const getTypeBreakdown = (events: DowntimeEvent[]) => {
    const map = new Map<string, number>();
    events.forEach(dt => {
      const type = dt.downtimeType || "Unknown";
      const durationHours = (dt.downtimeDuration || 0) / 3600;
      map.set(type, (map.get(type) || 0) + durationHours);
    });
    return map;
  };

  const getStationBreakdown = (events: DowntimeEvent[]) => {
    const map = new Map<string, number>();
    events.forEach(dt => {
      const stationNum = extractStationNumber(dt.productionStation);
      const stationId = mapStationId(stationNum);
      const durationHours = (dt.downtimeDuration || 0) / 3600;
      map.set(stationId, (map.get(stationId) || 0) + durationHours);
    });
    return map;
  };

  const getDailyDowntime = (events: DowntimeEvent[], dateRange: DateRange): Map<string, number> => {
    const dailyMap = new Map<string, number>();
    
    const startDate = new Date(dateRange.from);
    const endDate = new Date(dateRange.to);
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
      dailyMap.set(d.toISOString().split('T')[0], 0);
    }
    
    events.forEach(dt => {
      if (dt.productionDay) {
        const durationHours = (dt.downtimeDuration || 0) / 3600;
        dailyMap.set(dt.productionDay, (dailyMap.get(dt.productionDay) || 0) + durationHours);
      }
    });
    return dailyMap;
  };

  const typesA = getTypeBreakdown(eventsA);
  const typesB = getTypeBreakdown(eventsB);
  const stationsA = getStationBreakdown(eventsA);
  const stationsB = getStationBreakdown(eventsB);

  const allTypes = new Set([...Array.from(typesA.keys()), ...Array.from(typesB.keys())]);
  const typeChanges: CompareResult['typeChanges'] = [];

  allTypes.forEach(type => {
    const hoursA = typesA.get(type) || 0;
    const hoursB = typesB.get(type) || 0;
    const delta = hoursA - hoursB;
    typeChanges.push({
      type,
      durationA: Math.round(hoursA * 10) / 10,
      durationB: Math.round(hoursB * 10) / 10,
      delta: Math.round(delta * 10) / 10
    });
  });

  typeChanges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const allStations = new Set([...Array.from(stationsA.keys()), ...Array.from(stationsB.keys())]);
  const stationChanges: CompareResult['stationChanges'] = [];

  allStations.forEach(station => {
    const hoursA = stationsA.get(station) || 0;
    const hoursB = stationsB.get(station) || 0;
    const delta = hoursA - hoursB;
    const displayStation = station === NO_STATION ? "Unassigned" : station;
    stationChanges.push({
      station: displayStation,
      durationA: Math.round(hoursA * 10) / 10,
      durationB: Math.round(hoursB * 10) / 10,
      delta: Math.round(delta * 10) / 10
    });
  });

  stationChanges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const dailyA = getDailyDowntime(eventsA, periodA);
  const dailyB = getDailyDowntime(eventsB, periodB);

  const datesA = Array.from(dailyA.keys()).sort();
  const datesB = Array.from(dailyB.keys()).sort();

  const alignedDays = Math.min(datesA.length, datesB.length, 14);
  const trend: CompareResult['trend'] = [];

  for (let i = 0; i < alignedDays; i++) {
    const dateA = datesA[i] || "";
    const dateB = datesB[i] || "";
    const hoursA = dailyA.get(dateA) || 0;
    const hoursB = dailyB.get(dateB) || 0;

    trend.push({
      dayNumber: i + 1,
      dateA,
      dateB,
      hoursA: Math.round(hoursA * 10) / 10,
      hoursB: Math.round(hoursB * 10) / 10,
      delta: Math.round((hoursA - hoursB) * 10) / 10
    });
  }

  return {
    periodA: { start: periodA.from, end: periodA.to, kpi: kpiA },
    periodB: { start: periodB.from, end: periodB.to, kpi: kpiB },
    delta: {
      actual: kpiA.actual - kpiB.actual,
      plan: kpiA.planned - kpiB.planned,
      delta: kpiA.delta - kpiB.delta,
      availability: Math.round((kpiA.availability - kpiB.availability) * 10) / 10
    },
    typeChanges: typeChanges.slice(0, 10),
    stationChanges: stationChanges.slice(0, 10),
    trend
  };
}
