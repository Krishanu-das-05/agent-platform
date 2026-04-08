import { randomUUID } from "crypto";
import { query } from "./db/connection";
import type { SqlParam } from "./db/connection";
import type { 
  IStorage, 
  DowntimeFilters, 
  PlantSummary, 
  StationLossData, 
  ContextSummary,
  CopilotThread
} from "./storage";
import type { 
  KpiIndicator, 
  QStop, 
  PlcMessage, 
  LossCategory,
  StationData,
  ProductionSummary,
  TrendDataPoint,
  TimelineEvent,
  OeeCategory,
  DateRange,
  DowntimeBreakdown,
  DowntimeEvent,
  ShiftSummary,
  ReasonTreeNode,
  StoryLadder,
  CalendarDay,
  CompareResult,
  CoverageMetrics
} from "@shared/schema";
import { BAND_NAME } from "./domain/constants";
import { DowntimeFilterBuilder } from "./domain/filter-builder";
import { toDateString } from "./domain/row-mappers";


import {
  getAvailableDateRanges as kpiGetAvailableDateRanges,
  getKpiIndicators as kpiGetKpiIndicators,
  getProductionSummary as kpiGetProductionSummary,
  getTrendData as kpiGetTrendData,
  getShiftSummaries as kpiGetShiftSummaries,
  getAvailableShifts as kpiGetAvailableShifts,
  getLossCategories as kpiGetLossCategories,
  getLossCategoryById as kpiGetLossCategoryById,
  getCalendarHeatmap as kpiGetCalendarHeatmap,
  getStoryLadder as kpiGetStoryLadder,
  getCoverageMetrics as kpiGetCoverageMetrics,
} from "./db/queries/kpi-queries";

import {
  getDowntimeEvents as dtGetDowntimeEvents,
  getDowntimeBreakdown as dtGetDowntimeBreakdown,
  getDowntimeBreakdownByType as dtGetDowntimeBreakdownByType,
  getDowntimeTypes as dtGetDowntimeTypes,
  getReasonTree as dtGetReasonTree,
  getClassificationBreakdown as dtGetClassificationBreakdown,
  getContextSummary as dtGetContextSummary,
  getPlantSummary as dtGetPlantSummary,
} from "./db/queries/downtime-queries";

import {
  getAllStationsWithLosses as stGetAllStationsWithLosses,
  getStationById as stGetStationById,
  getStationLossesFromDowntime as stGetStationLossesFromDowntime,
} from "./db/queries/station-queries";

import {
  getCompareData as cmpGetCompareData,
} from "./db/queries/compare-queries";

// ── Row-type interfaces for query<T>() calls ────────────────────────────

interface TrendKpiRow {
  production_day: Date | string;
  total_actual: string;
  total_plan: string;
}

interface TrendDowntimeRow {
  production_day: Date | string;
  total_downtime: string;
  event_count: string;
}

export class PostgresStorage implements IStorage {

  async loadData(): Promise<void> {}

  async getQStops(_dateRange: DateRange): Promise<QStop[]> {
    return [];
  }

  async getPlcMessages(_dateRange: DateRange): Promise<PlcMessage[]> {
    return [];
  }

  async getAllPlcMessages(): Promise<PlcMessage[]> {
    return [];
  }

  async getStationQStops(_stationId: string, _dateRange: DateRange, _shifts?: number[]): Promise<QStop[]> {
    return [];
  }

  async getStationPlcMessages(_stationId: string, _dateRange: DateRange, _shifts?: number[]): Promise<PlcMessage[]> {
    return [];
  }

  async getAvailableDateRanges(): Promise<{
    kpi: { from: string; to: string } | null;
    downtime: { from: string; to: string } | null;
    recommended: { from: string; to: string };
  }> {
    return kpiGetAvailableDateRanges();
  }

  async getKpiIndicators(dateRange: DateRange): Promise<KpiIndicator[]> {
    return kpiGetKpiIndicators(dateRange);
  }

  async getProductionSummary(dateRange: DateRange): Promise<ProductionSummary | null> {
    return kpiGetProductionSummary(dateRange);
  }

  async getLossCategories(dateRange: DateRange): Promise<LossCategory[]> {
    return kpiGetLossCategories(dateRange);
  }

  async getLossCategoryById(category: OeeCategory, dateRange: DateRange): Promise<LossCategory | null> {
    return kpiGetLossCategoryById(category, dateRange);
  }

  async getStationsByCategory(category: OeeCategory, dateRange: DateRange): Promise<StationData[]> {
    return this.getAllStationsWithLosses({ dateRange });
  }

  async getAllStationsWithLosses(filters: DowntimeFilters): Promise<StationData[]> {
    return stGetAllStationsWithLosses(filters);
  }

  async getStationById(stationId: string, filters: DowntimeFilters): Promise<StationData | null> {
    return stGetStationById(stationId, filters);
  }

  async getTrendData(dateRange: DateRange): Promise<TrendDataPoint[]> {
    return kpiGetTrendData(dateRange);
  }

  async getTrendDataFiltered(filters: DowntimeFilters): Promise<TrendDataPoint[]> {
    if (!filters.stations || filters.stations.length === 0) {
      return this.getTrendData(filters.dateRange);
    }

    const fb = new DowntimeFilterBuilder(4).applyStandardFilters(filters);

    const sql = `
      SELECT 
        production_day,
        SUM(COALESCE(downtime_duration, 0)) as total_downtime,
        COUNT(*) as event_count
      FROM downtime_events 
      WHERE kpi_name = $1 
        AND production_day >= $2 AND production_day <= $3
        ${fb.toSql()}
      GROUP BY production_day ORDER BY production_day
    `;
    const params: SqlParam[] = [BAND_NAME, filters.dateRange.from, filters.dateRange.to, ...fb.getParams()];

    const downtimeResult = await query<TrendDowntimeRow>(sql, params);

    const kpiResult = await query<TrendKpiRow>(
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

    return downtimeResult.rows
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

  async getTimelineEvents(category: OeeCategory | null, dateRange: DateRange): Promise<TimelineEvent[]> {
    const result = await query<{
      downtime_id: string;
      production_station: string | null;
      downtime_type: string | null;
      classification_2: string | null;
      downtime_start: string;
      downtime_end: string;
      downtime_duration: number;
      downtime_description: string | null;
      message_text: string | null;
    }>(
      `SELECT downtime_id, production_station, downtime_type, classification_2,
              downtime_start, downtime_end, downtime_duration,
              downtime_description, message_text
       FROM downtime_events
       WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
       ORDER BY downtime_start DESC
       LIMIT 100`,
      [BAND_NAME, dateRange.from, dateRange.to]
    );

    return result.rows.map(row => ({
      id: row.downtime_id || randomUUID(),
      type: "fault" as const,
      station: row.production_station,
      description: row.downtime_description || row.message_text || row.downtime_type || "Downtime Event",
      startTime: row.downtime_start || "",
      endTime: row.downtime_end || "",
      duration: row.downtime_duration || 0,
      category: "technicDown" as OeeCategory,
    }));
  }

  async getStationEvents(stationId: string, dateRange: DateRange): Promise<TimelineEvent[]> {
    const result = await query<{
      downtime_id: string;
      production_station: string | null;
      downtime_type: string | null;
      downtime_start: string;
      downtime_end: string;
      downtime_duration: number;
      downtime_description: string | null;
      message_text: string | null;
    }>(
      `SELECT downtime_id, production_station, downtime_type,
              downtime_start, downtime_end, downtime_duration,
              downtime_description, message_text
       FROM downtime_events
       WHERE kpi_name = $1 AND production_day >= $2 AND production_day <= $3
             AND production_station = $4
       ORDER BY downtime_start DESC`,
      [BAND_NAME, dateRange.from, dateRange.to, stationId]
    );

    return result.rows.map(row => ({
      id: row.downtime_id || randomUUID(),
      type: "fault" as const,
      station: stationId,
      description: row.downtime_description || row.message_text || row.downtime_type || "Downtime Event",
      startTime: row.downtime_start || "",
      endTime: row.downtime_end || "",
      duration: row.downtime_duration || 0,
      category: "technicDown" as OeeCategory,
    }));
  }

  async getDowntimeBreakdown(filters: DowntimeFilters, date?: string, viewMode?: "daily" | "hourly"): Promise<DowntimeBreakdown[]> {
    return dtGetDowntimeBreakdown(filters, date, viewMode);
  }

  async getDowntimeEvents(filters: DowntimeFilters): Promise<DowntimeEvent[]> {
    return dtGetDowntimeEvents(filters);
  }

  async getShiftSummaries(dateRange: DateRange): Promise<ShiftSummary[]> {
    return kpiGetShiftSummaries(dateRange);
  }

  async getReasonTree(dayA: string, dayB: string, filters?: { shifts?: number[]; stations?: string[] }): Promise<ReasonTreeNode[]> {
    return dtGetReasonTree(dayA, dayB, filters);
  }

  async getAvailableShifts(dateRange: DateRange): Promise<number[]> {
    return kpiGetAvailableShifts(dateRange);
  }

  async getDowntimeTypes(): Promise<string[]> {
    return dtGetDowntimeTypes();
  }

  async getPlantSummary(filters: DowntimeFilters): Promise<PlantSummary> {
    return dtGetPlantSummary(filters);
  }

  async getStationLossesFromDowntime(filters: DowntimeFilters): Promise<StationLossData[]> {
    return stGetStationLossesFromDowntime(filters);
  }

  async getDowntimeBreakdownByType(filters: DowntimeFilters): Promise<DowntimeBreakdown[]> {
    return dtGetDowntimeBreakdownByType(filters);
  }

  async getStoryLadder(filters: DowntimeFilters): Promise<StoryLadder> {
    const events = await this.getDowntimeEvents(filters);
    return kpiGetStoryLadder(events, filters);
  }

  async getContextSummary(filters: DowntimeFilters): Promise<ContextSummary> {
    const events = await this.getDowntimeEvents(filters);
    return dtGetContextSummary(events, filters);
  }

  async getClassificationBreakdown(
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
    return dtGetClassificationBreakdown(filters, parentType, level, ancestors);
  }

  async getCalendarHeatmap(filters: DowntimeFilters): Promise<CalendarDay[]> {
    return kpiGetCalendarHeatmap(filters);
  }

  async getCompareData(
    periodA: DateRange, 
    periodB: DateRange, 
    filters?: Omit<DowntimeFilters, 'dateRange'>
  ): Promise<CompareResult> {
    const filtersA: DowntimeFilters = { dateRange: periodA, ...filters };
    const filtersB: DowntimeFilters = { dateRange: periodB, ...filters };

    const [summaryA, summaryB, eventsA, eventsB] = await Promise.all([
      this.getProductionSummary(periodA),
      this.getProductionSummary(periodB),
      this.getDowntimeEvents(filtersA),
      this.getDowntimeEvents(filtersB)
    ]);

    return cmpGetCompareData(periodA, periodB, summaryA, summaryB, eventsA, eventsB);
  }

  async getCoverageMetrics(): Promise<CoverageMetrics> {
    return kpiGetCoverageMetrics();
  }

  async createThread(threadId: string, userId: string): Promise<void> {
    await query<Record<string, unknown>>(
      `INSERT INTO copilot_threads (thread_id, user_id, title, created_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [threadId, userId, "New conversation"]
    );
  }

  async listThreads(userId: string): Promise<CopilotThread[]> {
    const result = await query<CopilotThread>(
      `SELECT thread_id, title, message_preview, created_at, updated_at
       FROM copilot_threads
       WHERE user_id = $1
       ORDER BY updated_at DESC
       LIMIT 50`,
      [userId]
    );
    return result.rows;
  }

  async deleteThread(threadId: string, userId?: string): Promise<void> {
    if (userId) {
      await query<Record<string, unknown>>(`DELETE FROM copilot_threads WHERE thread_id = $1 AND user_id = $2`, [threadId, userId]);
    } else {
      await query<Record<string, unknown>>(`DELETE FROM copilot_threads WHERE thread_id = $1`, [threadId]);
    }
  }

  async updateThreadPreview(threadId: string, preview: string, userId?: string): Promise<void> {
    if (userId) {
      await query<Record<string, unknown>>(
        `UPDATE copilot_threads SET message_preview = $1, updated_at = NOW() WHERE thread_id = $2 AND user_id = $3`,
        [preview, threadId, userId]
      );
    } else {
      await query<Record<string, unknown>>(
        `UPDATE copilot_threads SET message_preview = $1, updated_at = NOW() WHERE thread_id = $2`,
        [preview, threadId]
      );
    }
  }

  async updateThreadTitle(threadId: string, title: string, userId?: string): Promise<void> {
    if (userId) {
      await query<Record<string, unknown>>(
        `UPDATE copilot_threads SET title = $1, updated_at = NOW() WHERE thread_id = $2 AND user_id = $3`,
        [title, threadId, userId]
      );
    } else {
      await query<Record<string, unknown>>(
        `UPDATE copilot_threads SET title = $1, updated_at = NOW() WHERE thread_id = $2`,
        [title, threadId]
      );
    }
  }

  async getThreadTitle(threadId: string): Promise<string | null> {
    const result = await query<{ title: string }>(
      `SELECT title FROM copilot_threads WHERE thread_id = $1`,
      [threadId]
    );
    return result.rows[0]?.title ?? null;
  }
}

export const storage = new PostgresStorage();
