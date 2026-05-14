import { Trash2, RefreshCw, Database, Bot, Radio, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeepBlockRenderer } from "@/components/deep-agent/deep-block-renderer";
import { useWidgetData } from "@/hooks/use-widget-data";
import type { Widget } from "@shared/board-types";
import { cn } from "@/lib/utils";

interface WidgetCardProps {
  widget: Widget;
  editMode: boolean;
  onRemove: () => void;
}

const sourceIcons = {
  static: FileText,
  query: Database,
  agent: Bot,
  subscription: Radio,
};

export function WidgetCard({ widget, editMode, onRemove }: WidgetCardProps) {
  const { data, isLoading, error, lastUpdated } = useWidgetData(widget);
  const SourceIcon = sourceIcons[widget.dataSource.type];

  return (
    <div
      className={cn(
        "h-full rounded-lg border border-border bg-card flex flex-col overflow-hidden",
        editMode && "ring-1 ring-primary/30 cursor-move"
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border/50 shrink-0">
        <SourceIcon className="h-3 w-3 text-muted-foreground" />
        {widget.title && (
          <h4 className="text-[11px] font-medium text-muted-foreground truncate flex-1">
            {widget.title}
          </h4>
        )}
        {isLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
        {editMode && (
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5 text-destructive hover:text-destructive shrink-0"
            onClick={onRemove}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 p-3 overflow-auto">
        {error ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-[10px] text-destructive text-center">{error}</p>
          </div>
        ) : data ? (
          <DeepBlockRenderer blocks={[data]} />
        ) : (
          <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
            {isLoading ? "Loading..." : "No data"}
          </div>
        )}
      </div>

      {/* Footer */}
      {lastUpdated && !editMode && (
        <div className="px-3 py-1 border-t border-border/50 text-[9px] text-muted-foreground">
          Updated {lastUpdated.toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}
