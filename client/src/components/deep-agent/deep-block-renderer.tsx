import { cn } from "@/lib/utils";
import { formatValue, formatColumnHeader } from "@/lib/format-value";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Cell, Legend, PieChart, Pie, ScatterChart, Scatter, ZAxis,
} from "recharts";
import {
  TrendingUp, TrendingDown, Minus, ChevronRight, AlertTriangle,
  CheckCircle2, Info, MessageSquare,
} from "lucide-react";
import type { DeepResponseBlock } from "@shared/schema";

const CHART_COLORS = [
  "hsl(47, 100%, 48%)", "hsl(0, 72%, 51%)", "hsl(220, 70%, 55%)",
  "hsl(210, 100%, 42%)", "hsl(200, 50%, 50%)", "hsl(150, 60%, 45%)",
  "hsl(280, 60%, 55%)", "hsl(30, 90%, 50%)",
];

const SEVERITY_STYLES = {
  critical: "border-red-500/40 bg-red-500/5 text-red-400",
  warning: "border-amber-500/40 bg-amber-500/5 text-amber-400",
  info: "border-blue-500/40 bg-blue-500/5 text-blue-400",
};

const SEVERITY_DOT = {
  critical: "bg-red-500",
  warning: "bg-amber-500",
  info: "bg-blue-500",
};

function renderMarkdownSimple(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*"))
      return <em key={i}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`"))
      return <code key={i} className="px-1 py-0.5 rounded bg-muted text-xs">{part.slice(1, -1)}</code>;
    return part;
  });
}

interface DeepBlockRendererProps {
  blocks: DeepResponseBlock[];
  onFollowUp?: (question: string) => void;
}

export function DeepBlockRenderer({ blocks, onFollowUp }: DeepBlockRendererProps) {
  return (
    <div className="space-y-3" data-testid="deep-block-renderer">
      {blocks.map((block, idx) => (
        <div key={idx} data-testid={`deep-block-${block.type}-${idx}`}>
          <RenderBlock block={block} index={idx} onFollowUp={onFollowUp} />
        </div>
      ))}
    </div>
  );
}

function RenderBlock({
  block,
  index,
  onFollowUp,
}: {
  block: DeepResponseBlock;
  index: number;
  onFollowUp?: (q: string) => void;
}) {
  switch (block.type) {
    case "summary":
      return (
        <div className="text-sm leading-relaxed" data-testid={`text-summary-${index}`}>
          {renderMarkdownSimple(block.content)}
        </div>
      );

    case "insight":
      return (
        <Card className="p-3 space-y-2 border-l-2 border-l-violet-500/60" data-testid={`card-insight-${index}`}>
          <h4 className="text-xs font-semibold">{block.title}</h4>
          <div className="text-xs text-muted-foreground leading-relaxed">
            <p className="mb-1"><span className="font-medium text-foreground">Finding:</span> {renderMarkdownSimple(block.finding)}</p>
            <p className="mb-1"><span className="font-medium text-foreground">Evidence:</span> {renderMarkdownSimple(block.evidence)}</p>
            {block.recommendation && (
              <p><span className="font-medium text-foreground">Recommendation:</span> {renderMarkdownSimple(block.recommendation)}</p>
            )}
          </div>
        </Card>
      );

    case "reasoning":
      return (
        <div className="space-y-1.5" data-testid={`list-reasoning-${index}`}>
          {block.steps.map((step, i) => (
            <div key={i} className="flex items-start gap-2 text-xs" data-testid={`reasoning-step-${i}`}>
              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[10px] font-medium mt-0.5">
                {i + 1}
              </span>
              <span className="text-muted-foreground leading-relaxed">{renderMarkdownSimple(step)}</span>
            </div>
          ))}
        </div>
      );

    case "text":
      return (
        <div className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap" data-testid={`text-block-${index}`}>
          {renderMarkdownSimple(block.content)}
        </div>
      );

    case "metric_cards":
      return (
        <div className="grid grid-cols-2 gap-2" data-testid={`metrics-grid-${index}`}>
          {block.metrics.map((m, i) => (
            <Card key={i} className="p-2.5" data-testid={`metric-card-${i}`}>
              <p className="text-[10px] text-muted-foreground mb-0.5">{m.label}</p>
              <p className="text-lg font-bold">{m.value}</p>
              {m.delta && (
                <div className="flex items-center gap-1 mt-0.5">
                  {m.sentiment === "positive" ? (
                    <TrendingUp className="h-3 w-3 text-green-400" />
                  ) : m.sentiment === "negative" ? (
                    <TrendingDown className="h-3 w-3 text-red-400" />
                  ) : (
                    <Minus className="h-3 w-3 text-muted-foreground" />
                  )}
                  <span
                    className={cn(
                      "text-[10px]",
                      m.sentiment === "positive" ? "text-green-400" : m.sentiment === "negative" ? "text-red-400" : "text-muted-foreground"
                    )}
                  >
                    {m.delta}
                  </span>
                </div>
              )}
            </Card>
          ))}
        </div>
      );

    case "kpi_gauge": {
      const pct = block.target ? Math.min((block.value / block.target) * 100, 100) : 0;
      return (
        <Card className="p-3 text-center" data-testid={`gauge-${index}`}>
          <p className="text-[10px] text-muted-foreground mb-1">{block.label}</p>
          <div className="relative w-16 h-16 mx-auto">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted/30" />
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${pct} 100`} className="text-violet-500" />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-sm font-bold">
              {block.value}{block.unit}
            </span>
          </div>
          {block.target && (
            <p className="text-[10px] text-muted-foreground mt-1">Target: {block.target}{block.unit}</p>
          )}
        </Card>
      );
    }

    case "trend_indicator": {
      const isUp = block.delta > 0;
      return (
        <Card className="p-3 flex items-center gap-3" data-testid={`trend-${index}`}>
          <div>
            <p className="text-lg font-bold">{block.current}{block.unit || ""}</p>
            <p className="text-[10px] text-muted-foreground">Previous: {block.previous}{block.unit || ""}</p>
          </div>
          <Badge variant="outline" className={cn("text-xs", isUp ? "text-green-400 border-green-400/30" : "text-red-400 border-red-400/30")}>
            {isUp ? <TrendingUp className="h-3 w-3 mr-1" /> : <TrendingDown className="h-3 w-3 mr-1" />}
            {isUp ? "+" : ""}{block.delta}{block.unit || ""}
          </Badge>
        </Card>
      );
    }

    case "bar_chart":
      return (
        <Card className="p-3" data-testid={`chart-bar-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={block.data} layout={block.orientation === "horizontal" ? "vertical" : "horizontal"}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              {block.orientation === "horizontal" ? (
                <>
                  <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={80} />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                </>
              ) : (
                <>
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                </>
              )}
              <Tooltip contentStyle={{ fontSize: 11, background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
              <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                {block.data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="text-[10px] text-muted-foreground text-right mt-1">{block.unit}</p>
        </Card>
      );

    case "line_chart": {
      const mergedData: Record<string, Record<string, unknown>>[] = [];
      const xValues = new Set<string>();
      block.series.forEach((s) => s.data.forEach((d) => xValues.add(d.x)));
      const sortedX = Array.from(xValues);
      sortedX.forEach((x) => {
        const point: Record<string, unknown> = { x };
        block.series.forEach((s) => {
          const match = s.data.find((d) => d.x === x);
          if (match) point[s.name] = match.y;
        });
        mergedData.push(point as any);
      });

      return (
        <Card className="p-3" data-testid={`chart-line-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={mergedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="x" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ fontSize: 11, background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              {block.series.map((s, i) => (
                <Line
                  key={s.name}
                  dataKey={s.name}
                  name={s.name}
                  stroke={CHART_COLORS[i % CHART_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
          <p className="text-[10px] text-muted-foreground text-right mt-1">{block.unit}</p>
        </Card>
      );
    }

    case "pie_chart":
      return (
        <Card className="p-3" data-testid={`chart-pie-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie
                data={block.data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={65}
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                labelLine={false}
                fontSize={9}
              >
                {block.data.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ fontSize: 11, background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            </PieChart>
          </ResponsiveContainer>
        </Card>
      );

    case "scatter_plot":
      return (
        <Card className="p-3" data-testid={`chart-scatter-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <ResponsiveContainer width="100%" height={180}>
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="x" name={block.xLabel || "X"} tick={{ fontSize: 10 }} />
              <YAxis dataKey="y" name={block.yLabel || "Y"} tick={{ fontSize: 10 }} />
              <ZAxis range={[30, 30]} />
              <Tooltip contentStyle={{ fontSize: 11, background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
              <Scatter data={block.data} fill={CHART_COLORS[0]} />
            </ScatterChart>
          </ResponsiveContainer>
        </Card>
      );

    case "heatmap": {
      const maxVal = Math.max(...block.values.map((v) => v.value), 1);
      return (
        <Card className="p-3" data-testid={`chart-heatmap-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-[10px]">
              <thead>
                <tr>
                  <th className="p-1 text-left text-muted-foreground" />
                  {block.cols.map((c) => (
                    <th key={c} className="p-1 text-center text-muted-foreground font-medium">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((r) => (
                  <tr key={r}>
                    <td className="p-1 text-muted-foreground font-medium">{r}</td>
                    {block.cols.map((c) => {
                      const cell = block.values.find((v) => v.row === r && v.col === c);
                      const intensity = cell ? cell.value / maxVal : 0;
                      return (
                        <td
                          key={c}
                          className="p-1 text-center rounded"
                          style={{
                            backgroundColor: `hsla(0, 72%, 51%, ${intensity * 0.7})`,
                            color: intensity > 0.5 ? "white" : undefined,
                          }}
                        >
                          {cell ? cell.value.toFixed(1) : "-"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {block.unit && <p className="text-[10px] text-muted-foreground text-right mt-1">{block.unit}</p>}
        </Card>
      );
    }

    case "table":
    case "data_table": {
      const headers: string[] = block.type === "table" ? (block as any).headers : (block as any).columns;
      const rows: unknown[][] = block.rows || [];
      const title: string | undefined = block.title;
      return (
        <Card className="p-3 overflow-x-auto" data-testid={`table-data-${index}`}>
          {title && <p className="text-xs font-medium mb-2">{title}</p>}
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                {(headers || []).map((col: string) => (
                  <th key={col} className="p-1.5 text-left text-muted-foreground font-medium">{formatColumnHeader(col)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row: unknown[], ri: number) => (
                <tr key={ri} className="border-b border-border/30 hover:bg-muted/30">
                  {(Array.isArray(row) ? row : Object.values(row as Record<string, unknown>)).map((cell: unknown, ci: number) => {
                    const header = headers?.[ci] ?? "";
                    const formatted = formatValue(cell, header);
                    return (
                      <td
                        key={ci}
                        className={cn(
                          "p-1.5",
                          typeof cell === "number" || (typeof cell === "string" && /^-?\d+(\.\d+)?%?$/.test(cell.trim()))
                            ? "text-right font-mono"
                            : "text-left"
                        )}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      );
    }

    case "comparison_table":
      return (
        <Card className="p-3 overflow-x-auto" data-testid={`table-comparison-${index}`}>
          <p className="text-xs font-medium mb-2">{block.title}</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                <th className="p-1.5 text-left text-muted-foreground">Metric</th>
                <th className="p-1.5 text-right text-muted-foreground">A</th>
                <th className="p-1.5 text-right text-muted-foreground">B</th>
                <th className="p-1.5 text-right text-muted-foreground">Delta</th>
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, ri) => (
                <tr key={ri} className="border-b border-border/30">
                  <td className="p-1.5 font-medium">{r.label}</td>
                  <td className="p-1.5 text-right">{r.valueA}</td>
                  <td className="p-1.5 text-right">{r.valueB}</td>
                  <td className={cn("p-1.5 text-right", r.sentiment === "positive" ? "text-green-400" : r.sentiment === "negative" ? "text-red-400" : "")}>
                    {r.delta}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      );

    case "ranking_table":
      return (
        <Card className="p-3" data-testid={`table-ranking-${index}`}>
          {block.title && <p className="text-xs font-medium mb-2">{block.title}</p>}
          <div className="space-y-1">
            {block.rows.map((r, ri) => (
              <div key={ri} className="flex items-center gap-2 text-xs py-1 border-b border-border/20 last:border-0" data-testid={`ranking-row-${ri}`}>
                <span className="w-5 text-center font-bold text-muted-foreground">{r.rank}</span>
                <span className="flex-1 truncate">{r.label}</span>
                <span className="font-medium">{r.value}</span>
                {r.delta != null && (
                  <span className={cn("text-[10px]", r.sentiment === "positive" ? "text-green-400" : r.sentiment === "negative" ? "text-red-400" : "text-muted-foreground")}>
                    {r.delta > 0 ? "+" : ""}{r.delta}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Card>
      );

    case "root_cause_tree": {
      const roots = block.nodes.filter((n) => !n.parent);
      const getChildren = (parentId: string) => block.nodes.filter((n) => n.parent === parentId);

      function TreeNode({ node, depth }: { node: typeof block.nodes[0]; depth: number }) {
        const children = getChildren(node.id);
        const sev = node.severity || "info";
        return (
          <div style={{ marginLeft: depth * 16 }} data-testid={`tree-node-${node.id}`}>
            <div className={cn("flex items-center gap-1.5 py-1 px-2 rounded text-xs my-0.5 border", SEVERITY_STYLES[sev])}>
              {sev === "critical" ? <AlertTriangle className="h-3 w-3" /> : sev === "warning" ? <AlertTriangle className="h-3 w-3" /> : <Info className="h-3 w-3" />}
              <span>{node.label}</span>
              {node.value != null && <span className="ml-auto text-[10px] opacity-70">{node.value}</span>}
            </div>
            {children.map((c) => (
              <TreeNode key={c.id} node={c} depth={depth + 1} />
            ))}
          </div>
        );
      }

      return (
        <Card className="p-3" data-testid={`root-cause-tree-${index}`}>
          {block.title && <p className="text-xs font-medium mb-2">{block.title}</p>}
          {roots.map((r) => (
            <TreeNode key={r.id} node={r} depth={0} />
          ))}
        </Card>
      );
    }

    case "timeline":
      return (
        <Card className="p-3" data-testid={`timeline-${index}`}>
          {block.title && <p className="text-xs font-medium mb-2">{block.title}</p>}
          <div className="relative pl-4 border-l border-border/50 space-y-3">
            {block.events.map((evt, i) => {
              const sev = evt.severity || "info";
              return (
                <div key={i} className="relative" data-testid={`timeline-event-${i}`}>
                  <div className={cn("absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full border-2 border-card", SEVERITY_DOT[sev])} />
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span className="text-[10px] font-medium text-muted-foreground">{evt.time}</span>
                    {evt.duration != null && (
                      <span className="text-[10px] text-muted-foreground/60">{evt.duration}min</span>
                    )}
                  </div>
                  <p className="text-xs">{evt.label}</p>
                  {evt.description && <p className="text-[10px] text-muted-foreground mt-0.5">{evt.description}</p>}
                </div>
              );
            })}
          </div>
        </Card>
      );

    case "action_buttons":
      return (
        <div className="flex flex-wrap gap-1.5" data-testid={`actions-${index}`}>
          {block.buttons.map((btn, i) => (
            <button
              key={i}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-border bg-muted/30 hover:bg-muted transition-colors"
              data-testid={`action-btn-${i}`}
            >
              <ChevronRight className="h-3 w-3" />
              {btn.label}
            </button>
          ))}
        </div>
      );

    case "follow_up_questions":
      return (
        <div className="space-y-1.5" data-testid={`followups-${index}`}>
          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">Follow-up questions</p>
          {block.questions.map((q, i) => (
            <button
              key={i}
              onClick={() => onFollowUp?.(q)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-md border border-border/50 bg-muted/20 hover:bg-muted/40 transition-colors text-left"
              data-testid={`followup-btn-${i}`}
            >
              <MessageSquare className="h-3 w-3 text-violet-400 shrink-0" />
              <span>{q}</span>
            </button>
          ))}
        </div>
      );

    case "kpi":
    case "metric_card": {
      const b = block as any;
      const trendIcon = b.trend === "up" ? (
        <TrendingUp className="h-3 w-3 text-green-400" />
      ) : b.trend === "down" ? (
        <TrendingDown className="h-3 w-3 text-red-400" />
      ) : b.trend === "flat" ? (
        <Minus className="h-3 w-3 text-muted-foreground" />
      ) : null;
      const trendColor = b.trend === "up" ? "text-green-400 border-green-400/30" : b.trend === "down" ? "text-red-400 border-red-400/30" : "text-muted-foreground border-border";
      return (
        <Card className="p-3 inline-block min-w-[140px]" data-testid={`kpi-${index}`}>
          <p className="text-[10px] text-muted-foreground mb-1">{b.label}</p>
          <p className="text-xl font-bold">{formatValue(b.value, b.label)}</p>
          {b.trend && (
            <Badge variant="outline" className={cn("text-[10px] mt-1.5", trendColor)}>
              {trendIcon}
              <span className="ml-1">{b.trend}</span>
            </Badge>
          )}
          {b.delta && !b.trend && (
            <p className="text-[10px] text-muted-foreground mt-1">{b.delta}</p>
          )}
        </Card>
      );
    }

    default:
      return (
        <Card className="p-3 border-amber-500/30" data-testid={`block-unknown-${index}`}>
          <div className="flex items-center gap-1.5 mb-1">
            <AlertTriangle className="h-3 w-3 text-amber-400" />
            <span className="text-[10px] text-amber-400">Unknown block type: {(block as any).type}</span>
          </div>
          <pre className="text-[10px] text-muted-foreground overflow-x-auto">
            {JSON.stringify(block, null, 2)}
          </pre>
        </Card>
      );
  }
}
