import { cn } from "@/lib/utils";
import { Loader2, Brain, Wrench, CheckCircle2, AlertCircle, Pause, Eye } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import type { AgentTaskState } from "@/hooks/use-agent-runtime";

interface AgentStatusProps {
  taskState: AgentTaskState;
  onAcceptCheckpoint?: () => void;
}

export function AgentStatus({ taskState, onAcceptCheckpoint }: AgentStatusProps) {
  if (taskState.status === "idle" || taskState.status === "complete") {
    return null;
  }

  const confidencePercent = Math.round(taskState.confidence * 100);

  return (
    <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2 animate-in fade-in duration-300">
      <div className="flex items-center gap-2">
        <StatusIcon status={taskState.status} toolName={taskState.toolName} />
        <span className="text-xs font-medium text-foreground">
          <StatusLabel status={taskState.status} toolName={taskState.toolName} agentId={taskState.agentId} />
        </span>
        {taskState.iteration > 0 && (
          <span className="text-[10px] text-muted-foreground ml-auto">
            Step {taskState.iteration}
          </span>
        )}
      </div>

      {taskState.plan && taskState.status === "running" && (
        <p className="text-xs text-muted-foreground line-clamp-2">
          {taskState.plan}
        </p>
      )}

      {taskState.iteration > 0 && (
        <div className="flex items-center gap-2">
          <Progress value={confidencePercent} className="h-1.5 flex-1" />
          <span className="text-[10px] text-muted-foreground w-8 text-right">
            {confidencePercent}%
          </span>
        </div>
      )}

      {taskState.subagents.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {taskState.subagents.map((sa) => (
            <span
              key={sa.id}
              className={cn(
                "inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full",
                sa.status === "running"
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {sa.status === "running" && (
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
              )}
              {sa.status === "complete" && (
                <CheckCircle2 className="h-2.5 w-2.5 text-green-500" />
              )}
              {sa.specialization}
            </span>
          ))}
        </div>
      )}

      {taskState.checkpointOffer && (
        <div className="border-t border-border pt-2 mt-2">
          <div className="flex items-center gap-2">
            <Eye className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-xs text-amber-600">
              Agent is uncertain — partial results available
            </span>
          </div>
          {taskState.checkpointOffer.partialFindings.length > 0 && (
            <ul className="text-[10px] text-muted-foreground mt-1 pl-5 space-y-0.5 list-disc">
              {taskState.checkpointOffer.partialFindings.slice(0, 3).map((f, i) => (
                <li key={i} className="truncate">{f}</li>
              ))}
            </ul>
          )}
          {onAcceptCheckpoint && (
            <Button
              size="sm"
              variant="outline"
              className="mt-2 h-6 text-[10px] gap-1"
              onClick={onAcceptCheckpoint}
            >
              Accept partial results
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function StatusIcon({ status, toolName }: { status: string; toolName: string | null }) {
  if (status === "error") return <AlertCircle className="h-4 w-4 text-destructive" />;
  if (status === "waiting_approval") return <Pause className="h-4 w-4 text-amber-500" />;
  if (toolName) return <Wrench className="h-4 w-4 text-primary animate-pulse" />;
  return <Brain className="h-4 w-4 text-primary animate-pulse" />;
}

function StatusLabel({ status, toolName, agentId }: { status: string; toolName: string | null; agentId: string | null }) {
  if (status === "error") return "Task failed";
  if (status === "waiting_approval") return "Waiting for approval...";
  if (toolName) return `Executing: ${toolName}`;
  return `${agentId || "Agent"} is thinking...`;
}
