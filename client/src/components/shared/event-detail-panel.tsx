import { X, Clock, Calendar, MapPin, Layers, AlertTriangle, CheckCircle, MinusCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getCurrentLocale } from "@/i18n";
import type { DowntimeEvent } from "@shared/schema";

type ComparisonStatus = "new" | "gone" | "both";

interface EventDetailPanelProps {
  event: DowntimeEvent | null;
  comparisonStatus?: ComparisonStatus;
  isOpen: boolean;
  onClose: () => void;
}

const STATUS_KEYS: Record<ComparisonStatus, string> = {
  new: "eventDetail.newInDayA",
  gone: "eventDetail.resolvedInDayA",
  both: "eventDetail.presentInBoth",
};

const STATUS_COLORS: Record<ComparisonStatus, string> = {
  new: "bg-red-500/20 text-red-700 dark:text-red-400 border-red-500/30",
  gone: "bg-green-500/20 text-green-700 dark:text-green-400 border-green-500/30",
  both: "bg-muted text-muted-foreground border-border",
};

const STATUS_ICONS: Record<ComparisonStatus, typeof AlertTriangle> = {
  new: AlertTriangle,
  gone: CheckCircle,
  both: MinusCircle,
};

const TYPE_COLORS: Record<string, string> = {
  "Technik": "bg-red-500",
  "Organisation": "bg-orange-500",
  "Kleinausfall": "bg-amber-500",
  "StillstandGesteuert": "bg-blue-500",
};

export function EventDetailPanel({ event, comparisonStatus = "both", isOpen, onClose }: EventDetailPanelProps) {
  const { t } = useTranslation();
  if (!isOpen || !event) return null;

  const StatusIcon = STATUS_ICONS[comparisonStatus];
  const typeColor = TYPE_COLORS[event.downtimeType] || "bg-muted";

  const formatDuration = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return secs > 0 ? `${minutes}m ${secs}s` : `${minutes}m`;
  };

  const formatDateTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleString(getCurrentLocale(), {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div
      data-testid="panel-event-detail"
      className={cn(
        "fixed top-0 right-0 h-full w-96 bg-card border-l shadow-xl z-50 overflow-hidden",
        "transform transition-transform duration-300 ease-in-out",
        isOpen ? "translate-x-0" : "translate-x-full"
      )}
    >
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between p-4 border-b bg-muted/30">
          <h2 className="text-sm font-semibold">{t('eventDetail.title')}</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            data-testid="button-close-panel"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <Badge
            variant="outline"
            className={cn("w-fit flex items-center gap-1.5", STATUS_COLORS[comparisonStatus])}
          >
            <StatusIcon className="h-3.5 w-3.5" />
            {t(STATUS_KEYS[comparisonStatus])}
          </Badge>

          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.eventId')}</h3>
              <p className="text-sm font-mono">{event.id}</p>
            </div>

            <div className="flex items-start gap-2">
              <Clock className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.duration')}</h3>
                <p className="text-lg font-semibold">{formatDuration(event.downtimeDuration)}</p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.timeRange')}</h3>
                <p className="text-sm">
                  {formatDateTime(event.downtimeStartDatetime)}
                  {event.downtimeEndDatetime && (
                    <span className="text-muted-foreground"> {t('eventDetail.to')} {formatDateTime(event.downtimeEndDatetime)}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
              <div className="flex-1">
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.location')}</h3>
                <p className="text-sm">
                  {event.productionStation ? t('eventDetail.station', { id: event.productionStation }) : t('eventDetail.unknownStation')}
                  {event.area && (
                    <span className="text-muted-foreground block text-xs">{t('eventDetail.area', { area: event.area })}</span>
                  )}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" />
                {t('eventDetail.classificationPath')}
              </h3>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className={cn("w-1 h-5 rounded-full", typeColor)} />
                  <span className="text-sm font-medium">{event.downtimeType || t('eventDetail.unknown')}</span>
                </div>
                {event.classification2 && (
                  <div className="ml-4 flex items-center gap-2">
                    <div className="w-0.5 h-5 bg-border" />
                    <span className="text-sm">{event.classification2}</span>
                  </div>
                )}
                {event.classification3 && (
                  <div className="ml-8 flex items-center gap-2">
                    <div className="w-0.5 h-5 bg-border" />
                    <span className="text-sm text-muted-foreground">{event.classification3}</span>
                  </div>
                )}
                {event.classification4 && (
                  <div className="ml-12 flex items-center gap-2">
                    <div className="w-0.5 h-5 bg-border" />
                    <span className="text-sm text-muted-foreground">{event.classification4}</span>
                  </div>
                )}
              </div>
            </div>

            {event.typeOfLosses && (
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.typeOfLoss')}</h3>
                <p className="text-sm">{event.typeOfLosses}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.shift')}</h3>
                <p className="text-sm">{t('eventDetail.shiftNumber', { number: event.shiftNumber })}</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-1">{t('eventDetail.productionDay')}</h3>
                <p className="text-sm">{event.productionDay}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
