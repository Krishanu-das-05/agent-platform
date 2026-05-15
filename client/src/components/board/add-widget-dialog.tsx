import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { WidgetDataSource } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";

interface ConnectorInfo {
  id: string;
  type: string;
  name: string;
  description: string;
}

interface AddWidgetDialogProps {
  onAdd: (config: { title: string; dataSource: WidgetDataSource; type: DeepResponseBlock["type"] }) => void;
  onCancel: () => void;
}

type SourceType = "static" | "query" | "agent" | "subscription";

export function AddWidgetDialog({ onAdd, onCancel }: AddWidgetDialogProps) {
  const [sourceType, setSourceType] = useState<SourceType>("query");
  const [title, setTitle] = useState("");
  const [sql, setSql] = useState("");
  const [connectorId, setConnectorId] = useState("");
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [refreshMs, setRefreshMs] = useState("60000");
  const [objective, setObjective] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [widgetType, setWidgetType] = useState<DeepResponseBlock["type"]>("data_table");

  useEffect(() => {
    fetch("/api/connectors")
      .then(res => res.ok ? res.json() : [])
      .then((data: ConnectorInfo[]) => {
        setConnectors(data);
        if (data.length > 0 && !connectorId) {
          setConnectorId(data[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let dataSource: WidgetDataSource;

    switch (sourceType) {
      case "query":
        if (!sql.trim()) return;
        dataSource = { type: "query", sql: sql.trim(), connectorId: connectorId || undefined, refreshMs: parseInt(refreshMs) || 60000 };
        break;
      case "agent":
        if (!objective.trim()) return;
        dataSource = { type: "agent", objective: objective.trim() };
        break;
      case "subscription":
        if (!eventFilter.trim()) return;
        dataSource = { type: "subscription", eventFilter: eventFilter.trim() };
        break;
      default:
        dataSource = { type: "static", data: { type: "text", content: "Empty widget" } as any };
    }

    onAdd({ title: title.trim() || "Untitled Widget", dataSource, type: widgetType });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div
        className="bg-card border border-border rounded-lg shadow-lg w-full max-w-md p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-medium text-sm">Add Widget</h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Widget title"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Data Source</label>
            <div className="flex gap-1.5">
              {(["query", "agent", "subscription", "static"] as const).map((st) => (
                <Badge
                  key={st}
                  variant={sourceType === st ? "default" : "outline"}
                  className="cursor-pointer text-[10px]"
                  onClick={() => setSourceType(st)}
                >
                  {st === "query" ? "SQL Query" : st === "agent" ? "Agent" : st === "subscription" ? "Live Events" : "Static"}
                </Badge>
              ))}
            </div>
          </div>

          {sourceType === "query" && (
            <>
              {connectors.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">Data Source</label>
                  <select
                    value={connectorId}
                    onChange={(e) => setConnectorId(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    {connectors.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[10px] text-muted-foreground">SQL (read-only SELECT)</label>
                <textarea
                  value={sql}
                  onChange={(e) => setSql(e.target.value)}
                  placeholder="SELECT line, AVG(oee) as avg_oee FROM kpi_shift_indicators GROUP BY line"
                  rows={3}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-muted-foreground">Refresh Interval</label>
                <select
                  value={refreshMs}
                  onChange={(e) => setRefreshMs(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                >
                  <option value="30000">30 seconds</option>
                  <option value="60000">1 minute</option>
                  <option value="300000">5 minutes</option>
                  <option value="900000">15 minutes</option>
                  <option value="0">No auto-refresh</option>
                </select>
              </div>
            </>
          )}

          {sourceType === "agent" && (
            <div className="space-y-1">
              <label className="text-[10px] text-muted-foreground">Agent Objective</label>
              <textarea
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="What was the OEE for all lines today?"
                rows={2}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                required
              />
            </div>
          )}

          {sourceType === "subscription" && (
            <div className="space-y-1">
              <label className="text-[10px] text-muted-foreground">Event Filter</label>
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              >
                <option value="">Select event type...</option>
                <option value="task_done">Task completed</option>
                <option value="gate_escalated">Governance escalation</option>
                <option value="task_failed">Task failed</option>
                <option value="subagent_done">Subagent completed</option>
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Display Type</label>
            <div className="flex gap-1.5">
              {(["data_table", "metric_cards", "text", "summary"] as const).map((wt) => (
                <Badge
                  key={wt}
                  variant={widgetType === wt ? "default" : "outline"}
                  className="cursor-pointer text-[10px]"
                  onClick={() => setWidgetType(wt)}
                >
                  {wt === "metric_cards" ? "KPI" : wt === "text" ? "Text" : wt === "summary" ? "Summary" : "Table"}
                </Badge>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <Button type="submit" size="sm" className="flex-1">
              Add Widget
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
