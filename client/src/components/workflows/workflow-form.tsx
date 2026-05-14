import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface WorkflowDefinition {
  trigger: {
    type: "metric_threshold" | "schedule" | "manual";
    metric?: string;
    operator?: "lt" | "gt" | "eq";
    threshold?: number;
    schedule?: string;
  };
  action: {
    type: "run_investigation" | "generate_report" | "send_notification";
    objective: string;
    agentId?: string;
    notifyPersonas?: string[];
  };
}

interface WorkflowFormProps {
  onSubmit: (data: { name: string; description: string; icon: string; definition: WorkflowDefinition }) => void;
  onCancel: () => void;
  initial?: { name: string; description: string; icon: string; definition: WorkflowDefinition };
}

const METRICS = [
  { value: "oee", label: "OEE" },
  { value: "downtime_duration", label: "Downtime Duration (min)" },
  { value: "nio_rate", label: "NIO Rate (%)" },
  { value: "production_output", label: "Production Output" },
  { value: "availability", label: "Availability (%)" },
];

const OPERATORS = [
  { value: "lt", label: "<" },
  { value: "gt", label: ">" },
  { value: "eq", label: "=" },
];

const AGENTS = [
  { value: "orchestrator", label: "Orchestrator (multi-domain)" },
  { value: "kpi_analyst", label: "KPI Analyst" },
  { value: "downtime_analyst", label: "Downtime Analyst" },
  { value: "mrs_analyst", label: "MRS Analyst" },
  { value: "quality_analyst", label: "Quality Analyst" },
];

export function WorkflowForm({ onSubmit, onCancel, initial }: WorkflowFormProps) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [triggerType, setTriggerType] = useState<WorkflowDefinition["trigger"]["type"]>(
    initial?.definition.trigger.type || "metric_threshold"
  );
  const [metric, setMetric] = useState(initial?.definition.trigger.metric || "oee");
  const [operator, setOperator] = useState(initial?.definition.trigger.operator || "lt");
  const [threshold, setThreshold] = useState(initial?.definition.trigger.threshold?.toString() || "85");
  const [schedule, setSchedule] = useState(initial?.definition.trigger.schedule || "");
  const [actionType, setActionType] = useState<WorkflowDefinition["action"]["type"]>(
    initial?.definition.action.type || "run_investigation"
  );
  const [objective, setObjective] = useState(initial?.definition.action.objective || "");
  const [agentId, setAgentId] = useState(initial?.definition.action.agentId || "orchestrator");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !objective.trim()) return;

    const definition: WorkflowDefinition = {
      trigger: {
        type: triggerType,
        ...(triggerType === "metric_threshold" && {
          metric,
          operator: operator as "lt" | "gt" | "eq",
          threshold: parseFloat(threshold),
        }),
        ...(triggerType === "schedule" && { schedule }),
      },
      action: {
        type: actionType,
        objective: objective.trim(),
        agentId,
      },
    };

    onSubmit({ name: name.trim(), description: description.trim(), icon: "bot", definition });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-3">
        <label className="text-xs font-medium text-foreground">Name</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., OEE Alert"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          required
        />
      </div>

      <div className="space-y-3">
        <label className="text-xs font-medium text-foreground">Description</label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What this workflow does"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          required
        />
      </div>

      <div className="space-y-3">
        <label className="text-xs font-medium text-foreground">Trigger Type</label>
        <div className="flex gap-2">
          {(["metric_threshold", "schedule", "manual"] as const).map((t) => (
            <Badge
              key={t}
              variant={triggerType === t ? "default" : "outline"}
              className="cursor-pointer"
              onClick={() => setTriggerType(t)}
            >
              {t === "metric_threshold" ? "Metric Threshold" : t === "schedule" ? "Schedule" : "Manual"}
            </Badge>
          ))}
        </div>
      </div>

      {triggerType === "metric_threshold" && (
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground">Metric</label>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            >
              {METRICS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground">Operator</label>
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value as "lt" | "gt" | "eq")}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            >
              {OPERATORS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground">Threshold</label>
            <input
              type="number"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            />
          </div>
        </div>
      )}

      {triggerType === "schedule" && (
        <div className="space-y-1">
          <label className="text-[10px] text-muted-foreground">Cron Expression</label>
          <input
            type="text"
            value={schedule}
            onChange={(e) => setSchedule(e.target.value)}
            placeholder="0 */6 * * * (every 6 hours)"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      )}

      <div className="border-t border-border pt-4 space-y-3">
        <label className="text-xs font-medium text-foreground">Action</label>
        <div className="space-y-3">
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs"
          >
            {AGENTS.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>

          <textarea
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Agent objective, e.g.: Investigate why OEE dropped below threshold on the current shift and identify root causes."
            rows={3}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
            required
          />
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <Button type="submit" size="sm" className="flex-1">
          {initial ? "Update Workflow" : "Create Workflow"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
