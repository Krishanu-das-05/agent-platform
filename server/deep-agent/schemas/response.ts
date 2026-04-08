import { z } from "zod";

const MetricCardSchema = z.object({
  label: z.string(),
  value: z.string(),
  delta: z.string().nullable(),
  sentiment: z.enum(["positive", "negative", "neutral"]).nullable(),
});

const ChartDataPointSchema = z.object({
  name: z.string(),
  value: z.number(),
  color: z.string().nullable().optional(),
});

const ChartSeriesSchema = z.object({
  name: z.string(),
  data: z.array(z.object({ x: z.string(), y: z.number() })),
});

const ComparisonRowSchema = z.object({
  label: z.string(),
  valueA: z.string(),
  valueB: z.string(),
  delta: z.string(),
  sentiment: z.enum(["positive", "negative", "neutral"]),
});

const RankingRowSchema = z.object({
  rank: z.number(),
  label: z.string(),
  value: z.number(),
  delta: z.number().nullable(),
  sentiment: z.enum(["positive", "negative", "neutral"]).nullable(),
});

const RootCauseNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  parent: z.string().nullable(),
  severity: z.enum(["critical", "warning", "info"]).nullable(),
  value: z.number().nullable(),
});

const TimelineEventSchema = z.object({
  time: z.string(),
  label: z.string(),
  severity: z.enum(["critical", "warning", "info"]).nullable(),
  duration: z.number().nullable(),
  description: z.string().nullable(),
});

const HeatmapCellSchema = z.object({
  row: z.string(),
  col: z.string(),
  value: z.number(),
});

const UIActionSchema = z.union([
  z.object({ type: z.literal("navigate"), page: z.string() }),
  z.object({
    type: z.literal("set_filters"),
    filters: z.object({
      day: z.string().nullable(),
      station: z.string().nullable(),
      downtimeType: z.string().nullable(),
      hour: z.number().nullable(),
    }),
  }),
  z.object({
    type: z.literal("set_compare"),
    periodA: z.object({ from: z.string(), to: z.string() }),
    periodB: z.object({ from: z.string(), to: z.string() }),
  }),
  z.object({
    type: z.literal("navigate_and_filter"),
    page: z.string(),
    filters: z.object({
      day: z.string().nullable(),
      station: z.string().nullable(),
      downtimeType: z.string().nullable(),
      hour: z.number().nullable(),
    }),
  }),
]);

const ActionButtonSchema = z.object({
  label: z.string(),
  icon: z.string().nullable(),
  action: UIActionSchema,
});

export const ResponseBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("summary"), content: z.string() }),
  z.object({
    type: z.literal("insight"),
    title: z.string(),
    finding: z.string(),
    evidence: z.string(),
    recommendation: z.string().nullable(),
  }),
  z.object({
    type: z.literal("reasoning"),
    steps: z.array(z.string()),
  }),
  z.object({ type: z.literal("text"), content: z.string() }),

  z.object({
    type: z.literal("metric_cards"),
    metrics: z.array(MetricCardSchema),
  }),
  z.object({
    type: z.literal("kpi_gauge"),
    label: z.string(),
    value: z.number(),
    target: z.number().nullable(),
    unit: z.string(),
  }),
  z.object({
    type: z.literal("trend_indicator"),
    current: z.number(),
    previous: z.number(),
    delta: z.number(),
    unit: z.string().nullable(),
  }),

  z.object({
    type: z.literal("bar_chart"),
    title: z.string(),
    data: z.array(ChartDataPointSchema),
    unit: z.string(),
    orientation: z.enum(["vertical", "horizontal"]).nullable(),
  }),
  z.object({
    type: z.literal("line_chart"),
    title: z.string(),
    series: z.array(ChartSeriesSchema),
    xLabel: z.string().nullable(),
    yLabel: z.string().nullable(),
    unit: z.string(),
  }),
  z.object({
    type: z.literal("heatmap"),
    title: z.string(),
    rows: z.array(z.string()),
    cols: z.array(z.string()),
    values: z.array(HeatmapCellSchema),
    unit: z.string().nullable(),
  }),
  z.object({
    type: z.literal("scatter_plot"),
    title: z.string(),
    data: z.array(z.object({ x: z.number(), y: z.number(), label: z.string().nullable() })),
    xLabel: z.string().nullable(),
    yLabel: z.string().nullable(),
    unit: z.string().nullable(),
  }),
  z.object({
    type: z.literal("pie_chart"),
    title: z.string(),
    data: z.array(ChartDataPointSchema),
    unit: z.string().nullable(),
  }),

  z.object({
    type: z.literal("data_table"),
    title: z.string().nullable(),
    columns: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  }),
  z.object({
    type: z.literal("comparison_table"),
    title: z.string(),
    rows: z.array(ComparisonRowSchema),
  }),
  z.object({
    type: z.literal("ranking_table"),
    title: z.string().nullable(),
    rows: z.array(RankingRowSchema),
  }),

  z.object({
    type: z.literal("root_cause_tree"),
    title: z.string().nullable(),
    nodes: z.array(RootCauseNodeSchema),
  }),
  z.object({
    type: z.literal("timeline"),
    title: z.string().nullable(),
    events: z.array(TimelineEventSchema),
  }),

  z.object({
    type: z.literal("action_buttons"),
    buttons: z.array(ActionButtonSchema),
  }),
  z.object({
    type: z.literal("follow_up_questions"),
    questions: z.array(z.string()),
  }),
]);

export type DeepResponseBlock = z.infer<typeof ResponseBlockSchema>;

export const DeepResponseSchema = z.object({
  summary: z.string(),
  blocks: z.array(ResponseBlockSchema).nullable(),
  confidence: z.enum(["high", "medium", "low"]).nullable(),
  followUpQuestions: z.array(z.string()).nullable(),
});

export type DeepResponse = z.infer<typeof DeepResponseSchema>;
