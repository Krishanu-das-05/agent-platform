import type { Request } from "express";
import type { DowntimeFilters } from "../storage";
import type { DateRange } from "@shared/schema";
import { getDefaultDateRange } from "../routes/helpers";

export async function getDateRange(req: Request): Promise<DateRange> {
  const fromParam = req.query.from as string;
  const toParam = req.query.to as string;
  if (fromParam && toParam) {
    return { from: fromParam, to: toParam };
  }
  const defaults = await getDefaultDateRange();
  return { from: fromParam || defaults.from, to: toParam || defaults.to };
}

export async function getFilters(req: Request): Promise<DowntimeFilters> {
  const dateRange = await getDateRange(req);
  const shifts = req.query.shifts 
    ? (req.query.shifts as string).split(',').map(Number).filter((n: number) => !isNaN(n)) 
    : undefined;
  const downtimeTypes = req.query.types 
    ? (req.query.types as string).split(',') 
    : undefined;
  const includePlanned = req.query.includePlanned === 'true';
  const includeAbnehmer = req.query.includeAbnehmer !== 'false';
  const includeZubringer = req.query.includeZubringer !== 'false';
  const hour = req.query.hour;
  const hours = hour ? [parseInt(hour as string, 10)] : undefined;
  const stationId = req.query.stationId as string | undefined;
  const stations = stationId ? [stationId] : undefined;
  return { dateRange, shifts, downtimeTypes, includePlanned, includeAbnehmer, includeZubringer, hours, stations };
}

export function getCompareDateRanges(req: Request): { periodA: DateRange; periodB: DateRange } {
  const fromA = req.query.fromA as string;
  const toA = req.query.toA as string;
  const fromB = req.query.fromB as string;
  const toB = req.query.toB as string;
  return {
    periodA: { from: fromA, to: toA },
    periodB: { from: fromB, to: toB }
  };
}
