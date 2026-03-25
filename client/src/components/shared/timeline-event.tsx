import { cn, formatTime, formatDuration, OEE_CATEGORY_CONFIG } from "@/lib/utils";
import type { TimelineEvent, OeeCategory } from "@shared/schema";
import { AlertCircle, AlertTriangle, Info, XCircle } from "lucide-react";

interface TimelineEventItemProps {
  event: TimelineEvent;
  onClick?: () => void;
}

const TYPE_CONFIG = {
  fault: {
    icon: XCircle,
    bgClass: "bg-destructive/10",
    borderClass: "border-destructive/30",
    iconClass: "text-destructive",
  },
  qstop: {
    icon: AlertCircle,
    bgClass: "bg-warning/10",
    borderClass: "border-warning/30",
    iconClass: "text-warning",
  },
  warning: {
    icon: AlertTriangle,
    bgClass: "bg-chart-3/10",
    borderClass: "border-chart-3/30",
    iconClass: "text-chart-3",
  },
  message: {
    icon: Info,
    bgClass: "bg-chart-1/10",
    borderClass: "border-chart-1/30",
    iconClass: "text-chart-1",
  },
};

export function TimelineEventItem({ event, onClick }: TimelineEventItemProps) {
  const config = TYPE_CONFIG[event.type];
  const Icon = config.icon;
  const categoryConfig = event.category ? OEE_CATEGORY_CONFIG[event.category as OeeCategory] : null;

  return (
    <div
      className={cn(
        "flex items-start gap-3 p-3 rounded-md border cursor-pointer transition-all hover-elevate",
        config.bgClass,
        config.borderClass
      )}
      onClick={onClick}
      data-testid={`event-${event.id}`}
    >
      <Icon className={cn("h-5 w-5 mt-0.5 flex-shrink-0", config.iconClass)} />
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium truncate">{event.description}</p>
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatDuration(event.duration)}
          </span>
        </div>
        <div className="flex items-center gap-3 mt-1">
          {event.station && (
            <span className="text-xs text-muted-foreground">
              Station: {event.station}
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            {formatTime(event.startTime)} - {formatTime(event.endTime)}
          </span>
          {categoryConfig && (
            <span 
              className="text-xs px-1.5 py-0.5 rounded" 
              style={{ 
                backgroundColor: `${categoryConfig.color}20`,
                color: categoryConfig.color 
              }}
            >
              {categoryConfig.name}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface TimelineProps {
  events: TimelineEvent[];
  title?: string;
  onEventClick?: (event: TimelineEvent) => void;
}

export function Timeline({ events, title, onEventClick }: TimelineProps) {
  if (events.length === 0) {
    return (
      <div className="text-center py-12">
        <Info className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-50" />
        <p className="text-muted-foreground">No events in this time range</p>
      </div>
    );
  }

  return (
    <div data-testid="timeline">
      {title && (
        <h3 className="text-lg font-medium mb-4">{title}</h3>
      )}
      <div className="space-y-2">
        {events.map((event) => (
          <TimelineEventItem
            key={event.id}
            event={event}
            onClick={() => onEventClick?.(event)}
          />
        ))}
      </div>
    </div>
  );
}
