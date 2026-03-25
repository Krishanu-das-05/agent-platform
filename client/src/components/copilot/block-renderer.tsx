import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Cell, Legend,
} from "recharts";
import {
  TrendingUp, TrendingDown, Minus, ArrowRight,
  Calendar, MapPin, Tag, BarChart3, GitCompare, Filter, Eye, Clock,
  Zap, AlertTriangle, ChevronRight, ExternalLink, Search,
} from "lucide-react";
import { renderInlineMarkdown } from "@/lib/copilot-utils";
import type {
  ResponseBlock, MetricCard as MetricCardType, ChartDataPoint,
  ChartSeries, ComparisonRow, WaterfallDataPoint, UIActionButton, UIAction,
} from "@shared/schema";

const CHART_COLORS = [
  "hsl(47, 100%, 48%)",
  "hsl(0, 72%, 51%)",
  "hsl(220, 70%, 55%)",
  "hsl(210, 100%, 42%)",
  "hsl(200, 50%, 50%)",
  "hsl(150, 60%, 45%)",
  "hsl(280, 60%, 55%)",
  "hsl(30, 90%, 50%)",
];

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  calendar: Calendar,
  map_pin: MapPin,
  tag: Tag,
  bar_chart: BarChart3,
  git_compare: GitCompare,
  filter: Filter,
  eye: Eye,
  clock: Clock,
  zap: Zap,
  alert_triangle: AlertTriangle,
  chevron_right: ChevronRight,
  external_link: ExternalLink,
  search: Search,
  trending_up: TrendingUp,
  trending_down: TrendingDown,
  arrow_right: ArrowRight,
};

interface BlockRendererProps {
  blocks: ResponseBlock[];
  onAction?: (action: UIAction) => void;
}

export function BlockRenderer({ blocks, onAction }: BlockRendererProps) {
  return (
    <div className="space-y-3">
      {blocks.map((block, idx) => (
        <div key={idx} data-testid={`block-${block.type}-${idx}`}>
          <RenderBlock block={block} onAction={onAction} />
        </div>
      ))}
    </div>
  );
}

function RenderBlock({ block, onAction }: { block: ResponseBlock; onAction?: (action: UIAction) => void }) {
  switch (block.type) {
    case "text":
      return <TextBlock content={block.content} />;
    case "metric_cards":
      return <MetricCardsBlock metrics={block.metrics} />;
    case "bar_chart":
      return <BarChartBlock title={block.title} data={block.data} unit={block.unit} orientation={block.orientation ?? undefined} />;
    case "line_chart":
      return <LineChartBlock title={block.title} series={block.series} xLabel={block.xLabel ?? undefined} yLabel={block.yLabel ?? undefined} unit={block.unit} />;
    case "comparison_table":
      return <ComparisonTableBlock title={block.title} rows={block.rows} />;
    case "waterfall":
      return <WaterfallBlock title={block.title} data={block.data} unit={block.unit} />;
    case "action_buttons":
      return <ActionButtonsBlock buttons={block.buttons} onAction={onAction} />;
    default:
      return null;
  }
}

function TextBlock({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: JSX.Element[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`list-${elements.length}`} className="list-disc pl-4 space-y-1 my-1">
          {listItems.map((item, i) => (
            <li key={i} className="text-sm leading-relaxed">{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("### ")) { flushList(); elements.push(<h4 key={i} className="font-semibold text-sm mt-3 mb-1">{renderInlineMarkdown(line.slice(4))}</h4>); }
    else if (line.startsWith("## ")) { flushList(); elements.push(<h3 key={i} className="font-semibold text-sm mt-3 mb-1">{renderInlineMarkdown(line.slice(3))}</h3>); }
    else if (line.startsWith("# ")) { flushList(); elements.push(<h2 key={i} className="font-bold text-base mt-3 mb-1">{renderInlineMarkdown(line.slice(2))}</h2>); }
    else if (line.match(/^[-*]\s/)) { listItems.push(line.replace(/^[-*]\s/, "")); }
    else if (line.match(/^\d+\.\s/)) { listItems.push(line.replace(/^\d+\.\s/, "")); }
    else if (line.trim() === "") { flushList(); if (elements.length > 0) elements.push(<div key={`br-${i}`} className="h-2" />); }
    else { flushList(); elements.push(<p key={i} className="text-sm leading-relaxed">{renderInlineMarkdown(line)}</p>); }
  }
  flushList();
  return <div className="space-y-1">{elements}</div>;
}

function MetricCardsBlock({ metrics }: { metrics: MetricCardType[] }) {
  return (
    <div className={cn(
      "grid gap-2",
      metrics.length <= 2 ? "grid-cols-2" : metrics.length === 3 ? "grid-cols-3" : "grid-cols-2"
    )}>
      {metrics.map((m, i) => {
        const sentimentColor = m.sentiment === "positive"
          ? "text-green-500"
          : m.sentiment === "negative"
            ? "text-red-400"
            : "text-muted-foreground";
        const SentimentIcon = m.sentiment === "positive" ? TrendingUp
          : m.sentiment === "negative" ? TrendingDown : Minus;

        return (
          <Card key={i} className="p-3" data-testid={`metric-card-${i}`}>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide truncate">{m.label}</p>
            <p className="text-lg font-bold mt-0.5">{m.value}</p>
            {m.delta && (
              <div className={cn("flex items-center gap-1 mt-1", sentimentColor)}>
                <SentimentIcon className="h-3 w-3" />
                <span className="text-[10px]">{m.delta}</span>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function BarChartBlock({ title, data, unit, orientation }: {
  title: string; data: ChartDataPoint[]; unit: string; orientation?: "vertical" | "horizontal";
}) {
  const isHorizontal = orientation === "horizontal";
  return (
    <div data-testid="chart-bar">
      <p className="text-xs font-medium mb-2">{title}</p>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {isHorizontal ? (
            <BarChart data={data} layout="vertical" margin={{ left: 60, right: 10, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10 }} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={55} />
              <Tooltip
                contentStyle={{ fontSize: 11, backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                formatter={(val: number) => [`${val} ${unit}`, ""]}
              />
              <Bar dataKey="value" radius={[0, 3, 3, 0]}>
                {data.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color || CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          ) : (
            <BarChart data={data} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip
                contentStyle={{ fontSize: 11, backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                formatter={(val: number) => [`${val} ${unit}`, ""]}
              />
              <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                {data.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color || CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function LineChartBlock({ title, series, xLabel, yLabel, unit }: {
  title: string; series: ChartSeries[]; xLabel?: string; yLabel?: string; unit: string;
}) {
  const allXValues = Array.from(new Set(series.flatMap(s => s.data.map(d => d.x))));
  const merged = allXValues.map(x => {
    const row: Record<string, any> = { x };
    series.forEach(s => {
      const pt = s.data.find(d => d.x === x);
      row[s.name] = pt ? pt.y : null;
    });
    return row;
  });

  return (
    <div data-testid="chart-line">
      <p className="text-xs font-medium mb-2">{title}</p>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={merged} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
            <XAxis dataKey="x" tick={{ fontSize: 10 }} label={xLabel ? { value: xLabel, position: "insideBottom", offset: -2, fontSize: 10 } : undefined} />
            <YAxis tick={{ fontSize: 10 }} label={yLabel ? { value: yLabel, angle: -90, position: "insideLeft", fontSize: 10 } : undefined} />
            <Tooltip
              contentStyle={{ fontSize: 11, backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
              formatter={(val: number) => [`${val} ${unit}`, ""]}
            />
            {series.length > 1 && <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />}
            {series.map((s, idx) => (
              <Line
                key={s.name}
                type="monotone"
                dataKey={s.name}
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ComparisonTableBlock({ title, rows }: { title: string; rows: ComparisonRow[] }) {
  return (
    <div data-testid="table-comparison">
      <p className="text-xs font-medium mb-2">{title}</p>
      <div className="border rounded-md overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-muted/50">
              <th className="text-left p-2 font-medium">Metric</th>
              <th className="text-right p-2 font-medium">Period A</th>
              <th className="text-right p-2 font-medium">Period B</th>
              <th className="text-right p-2 font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t border-border/50">
                <td className="p-2 font-medium">{row.label}</td>
                <td className="p-2 text-right text-muted-foreground">{row.valueA}</td>
                <td className="p-2 text-right text-muted-foreground">{row.valueB}</td>
                <td className={cn(
                  "p-2 text-right font-medium",
                  row.sentiment === "positive" ? "text-green-500" : row.sentiment === "negative" ? "text-red-400" : "text-muted-foreground"
                )}>
                  {row.delta}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WaterfallBlock({ title, data, unit }: { title: string; data: WaterfallDataPoint[]; unit: string }) {
  let running = 0;
  const chartData = data.map(d => {
    if (d.isTotal) {
      const totalVal = running;
      return { name: d.name, invisible: 0, value: totalVal, isTotal: true };
    }
    const base = running;
    running += d.value;
    return { name: d.name, invisible: base, value: d.value, isTotal: false };
  });

  return (
    <div data-testid="chart-waterfall">
      <p className="text-xs font-medium mb-2">{title}</p>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 9 }} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip
              contentStyle={{ fontSize: 11, backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
              formatter={(val: number, name: string) => {
                if (name === "invisible") return [null, null];
                return [`${val} ${unit}`, ""];
              }}
            />
            <Bar dataKey="invisible" stackId="stack" fill="transparent" />
            <Bar dataKey="value" stackId="stack" radius={[3, 3, 0, 0]}>
              {chartData.map((entry, idx) => (
                <Cell key={idx} fill={entry.isTotal ? "hsl(220, 70%, 55%)" : "hsl(47, 100%, 48%)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ActionButtonsBlock({ buttons, onAction }: { buttons: UIActionButton[]; onAction?: (action: UIAction) => void }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="action-buttons">
      {buttons.map((btn, i) => {
        const IconComp = btn.icon ? ICON_MAP[btn.icon] : ArrowRight;
        return (
          <Button
            key={i}
            variant="outline"
            size="sm"
            onClick={() => onAction?.(btn.action)}
            className="gap-1.5"
            data-testid={`action-btn-${i}`}
          >
            {IconComp && <IconComp className="h-3 w-3" />}
            <span className="text-xs">{btn.label}</span>
          </Button>
        );
      })}
    </div>
  );
}