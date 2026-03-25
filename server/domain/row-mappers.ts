import { randomUUID } from "crypto";
import type { KpiIndicator, DowntimeEvent } from "@shared/schema";

export function toDateString(value: unknown): string {
  if (!value) return "";
  if (typeof value === 'string') return value.split('T')[0];
  if (value instanceof Date) return value.toISOString().split('T')[0];
  return String(value).split('T')[0];
}

export function mapKpiRowToIndicator(row: Record<string, unknown>): KpiIndicator {
  return {
    plant: (row.plant as string) || "",
    department: (row.department as string) || "",
    shop: (row.shop as string) || "",
    productionDay: toDateString(row.production_day),
    area: (row.area as string) || "",
    kpiName: (row.kpi_name as string) || "",
    shift: parseInt(String(row.shift)) || 0,
    actual: parseFloat(String(row.actual)) || 0,
    plan: parseFloat(String(row.plan)) || 0,
    delta: parseFloat(String(row.delta)) || 0,
    availability: parseFloat(String(row.availability)) || 0,
    utilization: parseFloat(String(row.utilization)) || 0,
    availabilityTechnic: parseFloat(String(row.availability_technic)) || 0,
    availabilityOrganization: parseFloat(String(row.availability_organization)) || 0,
    availabilityUnknown: parseFloat(String(row.availability_unknown)) || 0,
    noProduction: parseFloat(String(row.no_production)) || 0,
    productiveFreeTime: parseFloat(String(row.productive_free_time)) || 0,
    operationTime: parseFloat(String(row.operation_time)) || 0,
    businessOperationTime: parseFloat(String(row.business_operation_time)) || 0,
    unknown: parseFloat(String(row.unknown)) || 0,
    smallFailures: parseFloat(String(row.small_failures)) || 0,
    technicalDown: parseFloat(String(row.technical_down)) || 0,
    orgFault: parseFloat(String(row.org_fault)) || 0,
    setupTime: parseFloat(String(row.setup_time)) || 0,
    startUp: parseFloat(String(row.start_up)) || 0,
    manualSmallDowntimes: parseFloat(String(row.manual_small_downtimes)) || 0,
    quality: parseFloat(String(row.quality)) || 0,
    runShort: parseFloat(String(row.run_short)) || 0,
    runFull: parseFloat(String(row.run_full)) || 0,
    logistics: parseFloat(String(row.logistics)) || 0,
    tpmNotPlanned: parseFloat(String(row.tpm_not_planned)) || 0,
    cycleTimeVariation: parseFloat(String(row.cycle_time_variation)) || 0,
    cycleTimeLosses: parseFloat(String(row.cycle_time_losses)) || 0,
    lossesTechnic: parseFloat(String(row.losses_technic)) || 0,
    lossesOrganization: parseFloat(String(row.losses_organization)) || 0,
    lossesQualityMaterialSupply: parseFloat(String(row.losses_quality_material_supply)) || 0,
    lossesSmallFailures: parseFloat(String(row.losses_small_failures)) || 0,
    lossesQhSmall: parseFloat(String(row.losses_qh_small)) || 0,
    lossesRunShort: parseFloat(String(row.losses_run_short)) || 0,
    lossesRunFull: parseFloat(String(row.losses_run_full)) || 0,
    lossesUnknown: parseFloat(String(row.losses_unknown)) || 0,
    lossesOrientationValue: parseFloat(String(row.losses_orientation_value)) || 0,
    lossesTotal: parseFloat(String(row.losses_total)) || 0,
    lossesTotalExclRuns: parseFloat(String(row.losses_total_excl_runs)) || 0,
    oee: row.oee !== null && row.oee !== undefined ? parseFloat(String(row.oee)) : null,
    oeeTarget: row.oee_target !== null && row.oee_target !== undefined ? parseFloat(String(row.oee_target)) : null,
    timestamp: (row.timestamp as string) || "",
    teamName: (row.team_name as string) || null,
  };
}

export function mapDowntimeRowToEvent(row: Record<string, unknown>): DowntimeEvent {
  return {
    id: (row.downtime_id as string) || (row.id as string)?.toString() || randomUUID(),
    plant: (row.plant as string) || "",
    shop: (row.shop as string) || "",
    department: (row.department as string) || "",
    area: (row.area as string) || "",
    kpiName: (row.kpi_name as string) || "",
    productionDay: toDateString(row.production_day),
    shiftNumber: parseInt(String(row.shift_number)) || 0,
    downtimeStartDatetime: (row.downtime_start as string) || "",
    downtimeEndDatetime: (row.downtime_end as string) || "",
    downtimeDuration: parseInt(String(row.downtime_duration)) || 0,
    downtimeType: (row.downtime_type as string) || "",
    classification1: (row.classification_1 as string) || null,
    classification2: (row.classification_2 as string) || null,
    classification3: (row.classification_3 as string) || null,
    classification4: (row.classification_4 as string) || null,
    controlledDowntime: (row.controlled_downtime as boolean) === true,
    downtimeDescription: (row.downtime_description as string) || null,
    messageText: (row.message_text as string) || null,
    productionStation: (row.production_station as string) || null,
    gaeWaterfall: (row.gae_waterfall as string) || null,
    typeOfLosses: (row.type_of_losses as string) || null,
  };
}
