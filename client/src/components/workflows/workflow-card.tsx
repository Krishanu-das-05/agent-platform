import { Play, Pause, Trash2, Clock, CheckCircle2, XCircle, MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { WorkflowDefinition } from "./workflow-form";

export interface WorkflowData {
  id: string;
  name: string;
  description: string;
  icon: string;
  is_active: boolean;
  definition: WorkflowDefinition;
  run_count: number;
  last_run_at: string | null;
  last_run_status: string | null;
  avg_duration_ms: number | null;
  created_at: string;
}

interface WorkflowCardProps {
  workflow: WorkflowData;
  onToggle: () => void;
  onRun: () => void;
  onDelete: () => void;
  onSelect: () => void;
}

export function WorkflowCard({ workflow, onToggle, onRun, onDelete, onSelect }: WorkflowCardProps) {
  const trigger = workflow.definition.trigger;
  const triggerLabel = trigger.type === "metric_threshold"
    ? `${trigger.metric} ${trigger.operator === "lt" ? "<" : trigger.operator === "gt" ? ">" : "="} ${trigger.threshold}`
    : trigger.type === "schedule"
      ? `Cron: ${trigger.schedule}`
      : "Manual only";

  const statusIcon = workflow.last_run_status === "completed"
    ? <CheckCircle2 className="h-3 w-3 text-green-500" />
    : workflow.last_run_status === "failed"
      ? <XCircle className="h-3 w-3 text-destructive" />
      : null;

  return (
    <Card className="hover:border-primary/30 transition-colors">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div className="flex-1 cursor-pointer" onClick={onSelect}>
            <div className="flex items-center gap-2">
              <h3 className="font-medium text-sm">{workflow.name}</h3>
              <Badge variant={workflow.is_active ? "default" : "secondary"} className="text-[10px]">
                {workflow.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{workflow.description}</p>
          </div>
          <Switch
            checked={workflow.is_active}
            onCheckedChange={onToggle}
            className="shrink-0"
          />
        </div>

        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="font-mono bg-muted px-1.5 py-0.5 rounded">{triggerLabel}</span>
          <span>{workflow.run_count} runs</span>
          {workflow.last_run_at && (
            <span className="flex items-center gap-0.5">
              {statusIcon}
              {new Date(workflow.last_run_at).toLocaleDateString()}
            </span>
          )}
          {workflow.avg_duration_ms && (
            <span className="flex items-center gap-0.5">
              <Clock className="h-2.5 w-2.5" />
              {Math.round(workflow.avg_duration_ms / 1000)}s avg
            </span>
          )}
        </div>

        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="outline" className="gap-1 text-xs h-7" onClick={onRun}>
            <Play className="h-3 w-3" />
            Run Now
          </Button>
          <Button size="sm" variant="ghost" className="gap-1 text-xs h-7 text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
