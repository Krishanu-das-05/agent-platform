import type { DeepResponseBlock, MetricCard as MetricCardType } from "@shared/schema";

interface BlockRendererProps {
  blocks: DeepResponseBlock[];
}

export function BlockRenderer({ blocks }: BlockRendererProps) {
  return (
    <div className="space-y-3">
      {blocks.map((block, idx) => (
        <RenderBlock key={idx} block={block} />
      ))}
    </div>
  );
}

function RenderBlock({ block }: { block: DeepResponseBlock }) {
  switch (block.type) {
    case "summary":
    case "text":
      return <p className="text-sm whitespace-pre-wrap">{block.content}</p>;

    case "insight":
      return (
        <div className="space-y-1 border-l-2 border-primary/50 pl-3">
          <p className="text-sm font-medium">{block.title}</p>
          <p className="text-xs text-muted-foreground">{block.finding}</p>
          {block.recommendation && (
            <p className="text-xs text-primary">{block.recommendation}</p>
          )}
        </div>
      );

    case "reasoning":
      return (
        <ol className="list-decimal list-inside space-y-1 text-xs text-muted-foreground">
          {block.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      );

    case "metric_cards":
      return (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {block.metrics.map((m, i) => (
            <MetricCard key={i} metric={m} />
          ))}
        </div>
      );

    case "data_table":
      return (
        <div className="overflow-x-auto">
          {block.title && <p className="text-xs font-medium mb-1">{block.title}</p>}
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr>
                {block.columns.map((col) => (
                  <th key={col} className="text-left px-2 py-1 border-b border-border font-medium">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="px-2 py-1 border-b border-border/50">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "timeline":
      return (
        <div className="space-y-2">
          {block.title && <p className="text-xs font-medium">{block.title}</p>}
          {block.events.map((evt, i) => (
            <div key={i} className="flex gap-2 text-xs">
              <span className="text-muted-foreground shrink-0">{evt.time}</span>
              <span>{evt.label}</span>
            </div>
          ))}
        </div>
      );

    case "bar_chart":
    case "line_chart":
    case "pie_chart":
    case "heatmap":
    case "scatter_plot":
      return (
        <div className="p-3 border border-border rounded text-xs text-muted-foreground text-center">
          {block.title} (chart)
        </div>
      );

    default:
      return null;
  }
}

function MetricCard({ metric }: { metric: MetricCardType }) {
  return (
    <div className="rounded-md border border-border p-2">
      <p className="text-[10px] text-muted-foreground">{metric.label}</p>
      <p className="text-sm font-semibold">{metric.value}</p>
      {metric.delta && (
        <p className={`text-[10px] ${metric.sentiment === "positive" ? "text-green-600" : metric.sentiment === "negative" ? "text-red-600" : "text-muted-foreground"}`}>
          {metric.delta}
        </p>
      )}
    </div>
  );
}
