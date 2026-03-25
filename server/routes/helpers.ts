import type { DateRange } from "@shared/schema";
import type { DowntimeFilters } from "../storage";
import { DEFAULT_WINDOW_DAYS } from "../domain/constants";
import { storage } from "../postgres-storage";

interface CachedDateRange {
  from: string;
  to: string;
  cachedAt: number;
}

let cachedRange: CachedDateRange | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function getDefaultDateRange(): Promise<{ from: string; to: string }> {
  if (cachedRange && Date.now() - cachedRange.cachedAt < CACHE_TTL_MS) {
    return { from: cachedRange.from, to: cachedRange.to };
  }
  try {
    const ranges = await storage.getAvailableDateRanges();
    cachedRange = { from: ranges.recommended.from, to: ranges.recommended.to, cachedAt: Date.now() };
    return { from: cachedRange.from, to: cachedRange.to };
  } catch (e) {
    console.warn("Failed to fetch date range from DB, using fallback:", e);
  }
  return { from: "2025-07-24", to: "2025-12-08" };
}

async function capToWindow(range: { from?: string; to?: string }): Promise<DateRange> {
  const defaults = await getDefaultDateRange();
  const from = range.from || defaults.from;
  const to = range.to || defaults.to;
  if (DEFAULT_WINDOW_DAYS === null) return { from, to };
  return {
    from: from < defaults.from ? defaults.from : from,
    to: to > defaults.to ? defaults.to : to,
  };
}

export async function getDateRange(req: any): Promise<DateRange> {
  const fromParam = req.query.from as string | undefined;
  const toParam = req.query.to as string | undefined;
  return capToWindow({ from: fromParam, to: toParam });
}

export async function getFilters(req: any): Promise<DowntimeFilters> {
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

export async function getCompareDateRanges(req: any): Promise<{ periodA: DateRange; periodB: DateRange }> {
  const fromA = (req.query.fromA || req.query.aFrom) as string;
  const toA = (req.query.toA || req.query.aTo) as string;
  const fromB = (req.query.fromB || req.query.bFrom) as string;
  const toB = (req.query.toB || req.query.bTo) as string;
  return {
    periodA: await capToWindow({ from: fromA, to: toA }),
    periodB: await capToWindow({ from: fromB, to: toB }),
  };
}
