import { cn } from "@/lib/utils";
import { Loader2, CheckCircle2, Circle, ListTodo } from "lucide-react";
import { useState } from "react";
import type { ResearchStep } from "@/lib/deep-agent-context";

const STATUS_ICON = {
  pending: Circle,
  in_progress: Loader2,
  complete: CheckCircle2,
};

export function ResearchPlan({ steps }: { steps: ResearchStep[] }) {
  const [collapsed, setCollapsed] = useState(false);

  if (steps.length === 0) return null;

  const completedCount = steps.filter((s) => s.status === "complete").length;

  return (
    <div className="rounded-md border border-border/50 bg-muted/20" data-testid="research-plan">
      <button
        className="w-full flex items-center gap-2 px-3 py-2 text-left"
        onClick={() => setCollapsed(!collapsed)}
        data-testid="research-plan-toggle"
      >
        <ListTodo className="h-3.5 w-3.5 text-violet-400" />
        <span className="text-xs font-medium flex-1">Investigation Plan</span>
        <span className="text-[10px] text-muted-foreground">
          {completedCount}/{steps.length}
        </span>
      </button>
      {!collapsed && (
        <div className="px-3 pb-2 space-y-1">
          {steps.map((step, i) => {
            const Icon = STATUS_ICON[step.status];
            return (
              <div key={i} className="flex items-start gap-2" data-testid={`research-step-${i}`}>
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 mt-0.5 shrink-0",
                    step.status === "complete" ? "text-green-400" : step.status === "in_progress" ? "text-amber-400 animate-spin" : "text-muted-foreground/40"
                  )}
                />
                <span
                  className={cn(
                    "text-xs leading-relaxed",
                    step.status === "complete" ? "text-muted-foreground line-through" : step.status === "in_progress" ? "text-foreground" : "text-muted-foreground"
                  )}
                >
                  {step.text}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
