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

export type { CoverageMetrics } from "@shared/schema";

export interface DowntimeFilters {
  dateRange: DateRange;
  shifts?: number[];
  stations?: string[];
  downtimeTypes?: string[];
  classification2?: string[];
  classification3?: string[];
  classification4?: string[];
  includePlanned?: boolean;
  includeAbnehmer?: boolean;
  includeZubringer?: boolean;
  hours?: number[];
}


export interface PlantSummary {
  planned: number;
  actual: number;
  delta: number;
  availability: number;
  totalDowntimeMinutes: number;
  eventCount: number;
}

export interface StationLossData {
  stationId: string;
  totalDuration: number;
  eventCount: number;
  topReason: string;
  lostCars: number;
  downtimeTypes: Record<string, number>;
}

export interface ContextSummary {
  downtimeByType: Array<{
    type: string;
    durationHours: number;
    percentage: number;
    color: string;
  }>;
  hourlyDistribution: Array<{
    hour: number;
    durationMinutes: number;
    eventCount: number;
  }>;
  summary: {
    dominantDriver: { name: string; share: number };
    mainStation: { id: string; share: number };
    peakWindow: { hour: string; share: number };
    totalDowntimeHours: number;
    eventCount: number;
  };
}

export interface IStorage {
  getKpiIndicators(dateRange: DateRange): Promise<KpiIndicator[]>;
  getQStops(dateRange: DateRange): Promise<QStop[]>;
  getPlcMessages(dateRange: DateRange): Promise<PlcMessage[]>;
  getAllPlcMessages(): Promise<PlcMessage[]>;
  getProductionSummary(dateRange: DateRange): Promise<ProductionSummary | null>;
  getLossCategories(dateRange: DateRange): Promise<LossCategory[]>;
  getLossCategoryById(category: OeeCategory, dateRange: DateRange): Promise<LossCategory | null>;
  getStationsByCategory(category: OeeCategory, dateRange: DateRange): Promise<StationData[]>;
  getAllStationsWithLosses(filters: DowntimeFilters): Promise<StationData[]>;
  getStationById(stationId: string, filters: DowntimeFilters): Promise<StationData | null>;
  getTrendData(dateRange: DateRange): Promise<TrendDataPoint[]>;
  getTrendDataFiltered(filters: DowntimeFilters): Promise<TrendDataPoint[]>;
  getTimelineEvents(category: OeeCategory | null, dateRange: DateRange): Promise<TimelineEvent[]>;
  getStationEvents(stationId: string, dateRange: DateRange): Promise<TimelineEvent[]>;
  getStationQStops(stationId: string, dateRange: DateRange, shifts?: number[]): Promise<QStop[]>;
  getStationPlcMessages(stationId: string, dateRange: DateRange, shifts?: number[]): Promise<PlcMessage[]>;
  getDowntimeBreakdown(filters: DowntimeFilters, date?: string, viewMode?: "daily" | "hourly"): Promise<DowntimeBreakdown[]>;
  getAvailableDateRanges(): Promise<{
    kpi: { from: string; to: string } | null;
    downtime: { from: string; to: string } | null;
    recommended: { from: string; to: string };
  }>;
  getDowntimeEvents(filters: DowntimeFilters): Promise<DowntimeEvent[]>;
  getShiftSummaries(dateRange: DateRange): Promise<ShiftSummary[]>;
  getReasonTree(dayA: string, dayB: string, filters?: { shifts?: number[]; stations?: string[] }): Promise<ReasonTreeNode[]>;
  getAvailableShifts(dateRange: DateRange): Promise<number[]>;
  getDowntimeTypes(): Promise<string[]>;
  getPlantSummary(filters: DowntimeFilters): Promise<PlantSummary>;
  getStationLossesFromDowntime(filters: DowntimeFilters): Promise<StationLossData[]>;
  getDowntimeBreakdownByType(filters: DowntimeFilters): Promise<DowntimeBreakdown[]>;
  getStoryLadder(filters: DowntimeFilters): Promise<StoryLadder>;
  getCalendarHeatmap(filters: DowntimeFilters): Promise<CalendarDay[]>;
  getCompareData(periodA: DateRange, periodB: DateRange, filters?: Omit<DowntimeFilters, 'dateRange'>): Promise<CompareResult>;
  getCoverageMetrics(): Promise<CoverageMetrics>;
  getContextSummary(filters: DowntimeFilters): Promise<ContextSummary>;
  getClassificationBreakdown(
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
  }>>;

  createThread(threadId: string, userId: string): Promise<void>;
  listThreads(userId: string): Promise<CopilotThread[]>;
  deleteThread(threadId: string, userId?: string): Promise<void>;
  updateThreadPreview(threadId: string, preview: string, userId?: string): Promise<void>;
  updateThreadTitle(threadId: string, title: string, userId?: string): Promise<void>;
  getThreadTitle(threadId: string): Promise<string | null>;

  loadData(): Promise<void>;
}

export interface CopilotThread {
  thread_id: string;
  title: string;
  message_preview: string | null;
  created_at: string;
  updated_at: string;
}
