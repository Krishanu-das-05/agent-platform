export type KpiIndicator = {
  plant: string;
  department: string;
  shop: string;
  productionDay: string;
  area: string;
  kpiName: string;
  shift: number;
  actual: number;
  plan: number;
  delta: number;
  availability: number;
  utilization: number;
  availabilityTechnic: number;
  availabilityOrganization: number;
  availabilityUnknown: number;
  noProduction: number;
  productiveFreeTime: number;
  operationTime: number;
  businessOperationTime: number;
  unknown: number;
  smallFailures: number;
  technicalDown: number;
  orgFault: number;
  setupTime: number;
  startUp: number;
  manualSmallDowntimes: number;
  quality: number;
  runShort: number;
  runFull: number;
  logistics: number;
  tpmNotPlanned: number;
  cycleTimeVariation: number;
  cycleTimeLosses: number;
  lossesTechnic: number;
  lossesOrganization: number;
  lossesQualityMaterialSupply: number;
  lossesSmallFailures: number;
  lossesQhSmall: number;
  lossesRunShort: number;
  lossesRunFull: number;
  lossesUnknown: number;
  lossesOrientationValue: number;
  lossesTotal: number;
  lossesTotalExclRuns: number;
  oee: number | null;
  oeeTarget: number | null;
  timestamp: string;
  teamName: string | null;
};

export type QStop = {
  id: string;
  plant: string;
  department: string;
  shop: string;
  area: string;
  kpiName: string;
  shiftNumber: number;
  teamName: string | null;
  productionDay: string;
  stopName: string;
  stopBegin: string;
  stopEnd: string;
  stopDuration: number;
  timestamp: string;
  productionStation: string | null;
};

export type PlcMessage = {
  id: string;
  timestamp: string;
  plant: string;
  department: string;
  shop: string;
  area: string;
  productionDay: string;
  messageType: string;
  plcName: string;
  plcType: string;
  sectionId: number | null;
  deskId: number | null;
  stationId: number | null;
  teamName: string | null;
  ifd: boolean;
  documented: boolean;
  kpiName: string | null;
  technicalPlace: string | null;
  fgName: string | null;
  fgGroup: string | null;
  subFunction: string | null;
  operand: string | null;
  comment: string | null;
  messageStart: string;
  messageEnd: string;
  messageDuration: number;
  shiftNumber: number;
};

export type Fault = {
  id: string;
  plant: string;
  bodyNumber: string | null;
  productionNumber: string | null;
  partNo: string | null;
  faultType: string | null;
  faultLocation: string | null;
  checkpoint: string | null;
  inputTimestamp: string | null;
  shift: string | null;
  operator: string | null;
  comment: string | null;
  reworkState: number | null;
  reworkDuration: number | null;
  costcenter: string | null;
  groupId: string | null;
};

export type OeeCategory =
  | "equipmentFailures"
  | "setupAdjustments"
  | "minorStops"
  | "reducedSpeed"
  | "processDefects"
  | "startupRejects";

export type LossCategory = {
  id: string;
  name: string;
  description: string;
  category: OeeCategory;
  value: number;
  percentage: number;
  color: string;
  trend: number | null;
};

export type StationData = {
  id: string;
  name: string;
  area: string;
  lossValue: number;
  lossPercentage: number;
  availability: number;
  performance: number | null;
  quality: number | null;
  eventCount: number;
  topReason: string | null;
  downtimeTypes?: Record<string, number>;
};

export type ProductionSummary = {
  planned: number;
  actual: number;
  delta: number;
  deltaPercentage: number;
  availability: number;
  oee: number | null;
  period: string;
};

export type TrendDataPoint = {
  date: string;
  planned: number;
  actual: number;
  delta: number;
};

export type TimelineEvent = {
  id: string;
  type: "fault" | "qstop" | "warning" | "message";
  station: string | null;
  description: string;
  startTime: string;
  endTime: string;
  duration: number;
  category: OeeCategory | null;
};

export type DateRange = {
  from: string;
  to: string;
};

export type DowntimeBreakdown = {
  messageType: string;
  totalDuration: number;
  lostCars: number;
  percentage: number;
  eventCount: number;
  color: string;
};

export type DowntimeEvent = {
  id: string;
  plant: string;
  shop: string;
  department: string;
  area: string;
  kpiName: string;
  productionDay: string;
  shiftNumber: number;
  downtimeStartDatetime: string;
  downtimeEndDatetime: string;
  downtimeDuration: number;
  downtimeType: string;
  classification1: string | null;
  classification2: string | null;
  classification3: string | null;
  classification4: string | null;
  controlledDowntime: boolean;
  downtimeDescription: string | null;
  messageText: string | null;
  productionStation: string | null;
  gaeWaterfall: string | null;
  typeOfLosses: string | null;
};

export type ShiftSummary = {
  productionDay: string;
  shift: number;
  actual: number;
  plan: number;
  delta: number;
  availability: number;
  technicalDown: number;
  orgFault: number;
  smallFailures: number;
  quality: number;
  runShort: number;
  runFull: number;
  logistics: number;
  unknown: number;
  lossesTotal: number;
};

export interface ReasonTreeNode {
  id: string;
  name: string;
  level: number;
  parentId: string | null;
  durationDayA: number;
  durationDayB: number;
  delta: number;
  eventCount: number;
  children?: ReasonTreeNode[];
}

export interface StoryLadder {
  dominantType: { name: string; duration: number; share: number; };
  mainStation: { id: string; duration: number; share: number; };
  peakWindow: { type: 'hour' | 'shift'; value: string; duration: number; share: number; };
  confidence: number;
  totalDowntime: number;
}

export interface CalendarDay {
  date: string;
  actual: number;
  plan: number;
  delta: number;
  availability: number;
  downtimeMinutes: number;
  lostCars: number;
  eventCount: number;
}

export interface CoverageMetrics {
  kpi: { from: string; to: string } | null;
  downtime: { from: string; to: string } | null;
  overlap: { from: string; to: string } | null;
  gaps: {
    missingStation: number;
    outsideScope: number;
    missingType: number;
    plannedStops: number;
  };
}

export interface CompareResult {
  periodA: { start: string; end: string; kpi: ProductionSummary; };
  periodB: { start: string; end: string; kpi: ProductionSummary; };
  delta: { actual: number; plan: number; delta: number; availability: number; };
  typeChanges: Array<{ type: string; durationA: number; durationB: number; delta: number; }>;
  stationChanges: Array<{ station: string; durationA: number; durationB: number; delta: number; }>;
  trend: CompareTrendPoint[];
}

export interface CompareTrendPoint {
  dayNumber: number;
  dateA: string;
  dateB: string;
  hoursA: number;
  hoursB: number;
  delta: number;
}

export interface MetricCard {
  label: string;
  value: string;
  delta?: string | null;
  sentiment?: "positive" | "negative" | "neutral" | null;
}

export interface ChartDataPoint {
  name: string;
  value: number;
  color?: string | null;
}

export interface ChartSeries {
  name: string;
  data: { x: string; y: number }[];
}

export interface ComparisonRow {
  label: string;
  valueA: string;
  valueB: string;
  delta: string;
  sentiment: "positive" | "negative" | "neutral";
}

export interface WaterfallDataPoint {
  name: string;
  value: number;
  isTotal?: boolean | null;
}

export type UIAction =
  | { type: "navigate"; page: string }
  | { type: "set_filters"; filters: Partial<{ day: string; station: string; downtimeType: string; hour: number }> }
  | { type: "set_compare"; periodA: { from: string; to: string }; periodB: { from: string; to: string } }
  | { type: "navigate_and_filter"; page: string; filters: Partial<{ day: string; station: string; downtimeType: string; hour: number }> };

export interface UIActionButton {
  label: string;
  icon?: string | null;
  action: UIAction;
}

export type ResponseBlock =
  | { type: "text"; content: string }
  | { type: "metric_cards"; metrics: MetricCard[] }
  | { type: "bar_chart"; title: string; data: ChartDataPoint[]; unit: string; orientation?: "vertical" | "horizontal" | null }
  | { type: "line_chart"; title: string; series: ChartSeries[]; xLabel?: string | null; yLabel?: string | null; unit: string }
  | { type: "comparison_table"; title: string; rows: ComparisonRow[] }
  | { type: "waterfall"; title: string; data: WaterfallDataPoint[]; unit: string }
  | { type: "action_buttons"; buttons: UIActionButton[] };

export type DeepResponseBlock =
  | { type: "summary"; content: string }
  | { type: "insight"; title: string; finding: string; evidence: string; recommendation?: string | null }
  | { type: "reasoning"; steps: string[] }
  | { type: "text"; content: string }
  | { type: "metric_cards"; metrics: MetricCard[] }
  | { type: "kpi_gauge"; label: string; value: number; target?: number | null; unit: string }
  | { type: "trend_indicator"; current: number; previous: number; delta: number; unit?: string | null }
  | { type: "bar_chart"; title: string; data: ChartDataPoint[]; unit: string; orientation?: "vertical" | "horizontal" | null }
  | { type: "line_chart"; title: string; series: ChartSeries[]; xLabel?: string | null; yLabel?: string | null; unit: string }
  | { type: "heatmap"; title: string; rows: string[]; cols: string[]; values: { row: string; col: string; value: number }[]; unit?: string | null }
  | { type: "scatter_plot"; title: string; data: { x: number; y: number; label?: string | null }[]; xLabel?: string | null; yLabel?: string | null; unit?: string | null }
  | { type: "pie_chart"; title: string; data: ChartDataPoint[]; unit?: string | null }
  | { type: "data_table"; title?: string | null; columns: string[]; rows: string[][] }
  | { type: "comparison_table"; title: string; rows: ComparisonRow[] }
  | { type: "ranking_table"; title?: string | null; rows: { rank: number; label: string; value: number; delta?: number | null; sentiment?: "positive" | "negative" | "neutral" | null }[] }
  | { type: "root_cause_tree"; title?: string | null; nodes: { id: string; label: string; parent: string | null; severity?: "critical" | "warning" | "info" | null; value?: number | null }[] }
  | { type: "timeline"; title?: string | null; events: { time: string; label: string; severity?: "critical" | "warning" | "info" | null; duration?: number | null; description?: string | null }[] }
  | { type: "action_buttons"; buttons: UIActionButton[] }
  | { type: "follow_up_questions"; questions: string[] };

export interface DeepResponse {
  summary: string;
  blocks?: DeepResponseBlock[] | null;
  confidence?: "high" | "medium" | "low" | null;
  followUpQuestions?: string[] | null;
}

export interface DeepSystemSkillRecord {
  id: number;
  name: string;
  description: string;
  content: string;
  domain: string;
  version: number;
  active: boolean;
}

export interface DeepUserSkillRecord {
  id: number;
  userId: string;
  name: string;
  description: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface InsertDeepSystemSkill {
  name: string;
  description: string;
  content: string;
  domain: string;
  version?: number;
  active?: boolean;
}

export interface InsertDeepUserSkill {
  userId: string;
  name: string;
  description: string;
  content: string;
}
