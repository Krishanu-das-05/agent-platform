import { CheckCircle2, XCircle, Loader2, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  triggered_by: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  result: unknown;
  error: string | null;
}

interface WorkflowRunsListProps {
  runs: WorkflowRun[];
}

export function WorkflowRunsList({ runs }: WorkflowRunsListProps) {
  if (runs.length === 0) {
    return (
      <div className="text-center py-6">
        <p className="text-xs text-muted-foreground">No runs yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {runs.map((run) => (
        <div
          key={run.id}
          className="flex items-center gap-3 px-3 py-2 rounded-md border border-border text-xs"
        >
          <StatusIcon status={run.status} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                {run.status}
              </Badge>
              <span className="text-muted-foreground">by {run.triggered_by}</span>
            </div>
            {run.error && (
              <p className="text-destructive text-[10px] mt-0.5 truncate">{run.error}</p>
            )}
          </div>
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0">
            <Clock className="h-2.5 w-2.5" />
            {formatDuration(run.started_at, run.completed_at)}
          </div>
          <span className="text-[10px] text-muted-foreground shrink-0">
            {new Date(run.started_at).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case "completed":
      return <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />;
    case "failed":
      return <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />;
    case "running":
      return <Loader2 className="h-3.5 w-3.5 text-primary animate-spin shrink-0" />;
    default:
      return <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
  }
}

function formatDuration(start: string, end: string | null): string {
  if (!end) return "running...";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 60_000)}m`;
}
