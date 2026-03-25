import { useState } from "react";
import { cn } from "@/lib/utils";
import { Database, Loader2, CheckCircle2, AlertCircle, ChevronDown } from "lucide-react";
import type { ToolProgressItem } from "@/lib/deep-agent-context";

const STATUS_ICON = {
  executing: Loader2,
  complete: CheckCircle2,
  error: AlertCircle,
};

export function ToolProgress({ items }: { items: ToolProgressItem[] }) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const visible = expanded ? items : items.slice(-3);
  const hiddenCount = items.length - 3;

  return (
    <div className="space-y-1" data-testid="tool-progress">
      {!expanded && hiddenCount > 0 && (
        <button
          className="flex items-center gap-1 px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => setExpanded(true)}
          data-testid="button-show-more-tools"
        >
          <ChevronDown className="h-2.5 w-2.5" />
          Show {hiddenCount} more
        </button>
      )}
      {visible.map((item) => {
        const Icon = STATUS_ICON[item.status];
        return (
          <div
            key={item.id}
            className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-muted/30 border border-border/30"
            data-testid={`tool-progress-${item.id}`}
          >
            <Database className="h-3 w-3 text-muted-foreground shrink-0" />
            <span className="text-[10px] text-muted-foreground truncate flex-1">
              {item.query ? item.query.substring(0, 80) : "SQL query"}
            </span>
            <Icon
              className={cn(
                "h-3 w-3 shrink-0",
                item.status === "executing" && "text-amber-400 animate-spin",
                item.status === "complete" && "text-green-400",
                item.status === "error" && "text-red-400"
              )}
            />
            {item.status === "complete" && item.rowCount != null && (
              <span className="text-[10px] text-muted-foreground">{item.rowCount}r</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
