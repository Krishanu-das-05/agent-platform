import { randomUUID } from "crypto";
import type { KpiIndicator, DowntimeEvent, DateRange } from "@shared/schema";

export const BAND_NAME = "FW4SFFW4";
export const STATION_RANGE_START = 320;
export const STATION_RANGE_END = 339;
export const SHIFT_DURATION_MINUTES = 480;
export const NO_STATION = "NO_STATION";

export const LOSS_DRIVER_TYPES = ["Organisation", "Technik", "Kleinausfall", "Qualität", "Materialversorgung", "Unbekannt"];
export const PLANNED_STOP_TYPE = "StillstandGesteuert";
export const CLASSIFICATION_2_ABNEHMER = 'Abnehmer';
export const CLASSIFICATION_2_ZUBRINGER = 'Zubringer';

export { DEFAULT_WINDOW_DAYS } from "../../domain/constants";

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

export function toDateString(value: any): string {
  if (!value) return "";
  if (typeof value === 'string') return value.split('T')[0];
  if (value instanceof Date) return value.toISOString().split('T')[0];
  return String(value).split('T')[0];
}

export function mapKpiRowToIndicator(row: any): KpiIndicator {
  return {
    plant: row.plant || "",
    department: row.department || "",
    shop: row.shop || "",
    productionDay: toDateString(row.production_day),
    area: row.area || "",
    kpiName: row.kpi_name || "",
    shift: parseInt(row.shift) || 0,
    actual: parseFloat(row.actual) || 0,
    plan: parseFloat(row.plan) || 0,
    delta: parseFloat(row.delta) || 0,
    availability: parseFloat(row.availability) || 0,
    utilization: parseFloat(row.utilization) || 0,
    availabilityTechnic: parseFloat(row.availability_technic) || 0,
    availabilityOrganization: parseFloat(row.availability_organization) || 0,
    availabilityUnknown: parseFloat(row.availability_unknown) || 0,
    noProduction: parseFloat(row.no_production) || 0,
    productiveFreeTime: parseFloat(row.productive_free_time) || 0,
    operationTime: parseFloat(row.operation_time) || 0,
    businessOperationTime: parseFloat(row.business_operation_time) || 0,
    unknown: parseFloat(row.unknown) || 0,
    smallFailures: parseFloat(row.small_failures) || 0,
    technicalDown: parseFloat(row.technical_down) || 0,
    orgFault: parseFloat(row.org_fault) || 0,
    setupTime: parseFloat(row.setup_time) || 0,
    startUp: parseFloat(row.start_up) || 0,
    manualSmallDowntimes: parseFloat(row.manual_small_downtimes) || 0,
    quality: parseFloat(row.quality) || 0,
    runShort: parseFloat(row.run_short) || 0,
    runFull: parseFloat(row.run_full) || 0,
    logistics: parseFloat(row.logistics) || 0,
    tpmNotPlanned: parseFloat(row.tpm_not_planned) || 0,
    cycleTimeVariation: parseFloat(row.cycle_time_variation) || 0,
    cycleTimeLosses: parseFloat(row.cycle_time_losses) || 0,
    lossesTechnic: parseFloat(row.losses_technic) || 0,
    lossesOrganization: parseFloat(row.losses_organization) || 0,
    lossesQualityMaterialSupply: parseFloat(row.losses_quality_material_supply) || 0,
    lossesSmallFailures: parseFloat(row.losses_small_failures) || 0,
    lossesQhSmall: parseFloat(row.losses_qh_small) || 0,
    lossesRunShort: parseFloat(row.losses_run_short) || 0,
    lossesRunFull: parseFloat(row.losses_run_full) || 0,
    lossesUnknown: parseFloat(row.losses_unknown) || 0,
    lossesOrientationValue: parseFloat(row.losses_orientation_value) || 0,
    lossesTotal: parseFloat(row.losses_total) || 0,
    lossesTotalExclRuns: parseFloat(row.losses_total_excl_runs) || 0,
    oee: row.oee !== null ? parseFloat(row.oee) : null,
    oeeTarget: row.oee_target !== null ? parseFloat(row.oee_target) : null,
    timestamp: row.timestamp || "",
    teamName: row.team_name || null,
  };
}

export function mapDowntimeRowToEvent(row: any): DowntimeEvent {
  return {
    id: row.downtime_id || row.id?.toString() || randomUUID(),
    plant: row.plant || "",
    shop: row.shop || "",
    department: row.department || "",
    area: row.area || "",
    kpiName: row.kpi_name || "",
    productionDay: toDateString(row.production_day),
    shiftNumber: parseInt(row.shift_number) || 0,
    downtimeStartDatetime: row.downtime_start || "",
    downtimeEndDatetime: row.downtime_end || "",
    downtimeDuration: parseInt(row.downtime_duration) || 0,
    downtimeType: row.downtime_type || "",
    classification1: row.classification_1 || null,
    classification2: row.classification_2 || null,
    classification3: row.classification_3 || null,
    classification4: row.classification_4 || null,
    controlledDowntime: row.controlled_downtime === true,
    downtimeDescription: row.downtime_description || null,
    messageText: row.message_text || null,
    productionStation: row.production_station || null,
    gaeWaterfall: row.gae_waterfall || null,
    typeOfLosses: row.type_of_losses || null,
  };
}
