import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import type { WorkflowData } from "@/components/workflows/workflow-card";

export type ChatMode = "agent" | "workflow" | "hybrid";

interface ModeSelectorProps {
  mode: ChatMode;
  onModeChange: (mode: ChatMode) => void;
  workflowId: string | null;
  onWorkflowChange: (id: string | null) => void;
}

export function ModeSelector({ mode, onModeChange, workflowId, onWorkflowChange }: ModeSelectorProps) {
  const { data: workflows = [] } = useQuery<WorkflowData[]>({
    queryKey: ["/api/workflows/active"],
    queryFn: async () => {
      const res = await fetch("/api/workflows");
      if (!res.ok) return [];
      const all: WorkflowData[] = await res.json();
      return all.filter((w) => w.is_active);
    },
  });

  const showWorkflowSelect = mode === "workflow" || mode === "hybrid";

  return (
    <div className="flex items-center gap-2 py-1.5">
      <span className="text-[10px] text-muted-foreground">Mode:</span>
      <div className="flex gap-0.5">
        {(["agent", "workflow", "hybrid"] as const).map((m) => (
          <button
            key={m}
            onClick={() => onModeChange(m)}
            className={cn(
              "px-2.5 py-1 text-[11px] rounded-full transition-colors capitalize",
              mode === m
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground border border-border hover:bg-muted"
            )}
          >
            {m}
          </button>
        ))}
      </div>
      {showWorkflowSelect && workflows.length > 0 && (
        <div className="flex items-center gap-1.5 ml-2">
          <span className="text-[10px] text-muted-foreground">Using:</span>
          <select
            value={workflowId || ""}
            onChange={(e) => onWorkflowChange(e.target.value || null)}
            className="text-[11px] rounded-md border border-border bg-background px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-primary max-w-[180px]"
          >
            <option value="">Select workflow...</option>
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
