// ---------------------------------------------------------------------------
// Platform Response Types — Used by the agent runtime and client
// ---------------------------------------------------------------------------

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
  | { type: "set_filters"; filters: Record<string, unknown> }
  | { type: "navigate_and_filter"; page: string; filters: Record<string, unknown> };

export interface UIActionButton {
  label: string;
  icon?: string | null;
  action: UIAction;
}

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
