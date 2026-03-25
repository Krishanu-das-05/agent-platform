import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Timeline } from "@/components/shared/timeline-event";
import { DataTable } from "@/components/shared/data-table";
import { TimelineSkeleton, TableSkeleton, MetricCardSkeleton } from "@/components/shared/skeleton-loader";
import { EmptyState } from "@/components/shared/empty-state";
import { X, Clock, MessageSquare, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNumber, formatDuration, formatDateTime, OEE_CATEGORY_CONFIG } from "@/lib/utils";
import type { StationData, TimelineEvent, QStop, PlcMessage, OeeCategory, DateRange } from "@shared/schema";

interface StationDetailPanelProps {
  station: StationData;
  category: OeeCategory;
  dateRange: DateRange;
  onClose: () => void;
}

export function StationDetailPanel({
  station,
  category,
  dateRange,
  onClose,
}: StationDetailPanelProps) {
  const categoryConfig = OEE_CATEGORY_CONFIG[category];

  const { data: events, isLoading: eventsLoading } = useQuery<TimelineEvent[]>({
    queryKey: [`/api/events/station/${encodeURIComponent(station.id)}?from=${dateRange.from}&to=${dateRange.to}`],
  });

  const { data: qstops, isLoading: qstopsLoading } = useQuery<QStop[]>({
    queryKey: [`/api/qstops?stationId=${encodeURIComponent(station.id)}&from=${dateRange.from}&to=${dateRange.to}`],
  });

  const { data: plcMessages, isLoading: plcLoading } = useQuery<PlcMessage[]>({
    queryKey: [`/api/plc-messages?stationId=${encodeURIComponent(station.id)}&from=${dateRange.from}&to=${dateRange.to}`],
  });

  const qstopColumns = [
    { key: "stopName", header: "Stop Name", sortable: true },
    { key: "productionDay", header: "Date", sortable: true },
    { 
      key: "stopDuration", 
      header: "Duration", 
      sortable: true,
      align: "right" as const,
      render: (value: number) => formatDuration(value),
    },
    { 
      key: "stopBegin", 
      header: "Start Time",
      render: (value: string) => formatDateTime(value),
    },
    { 
      key: "shiftNumber", 
      header: "Shift",
      align: "center" as const,
      render: (value: number) => <Badge variant="outline">Shift {value}</Badge>,
    },
  ];

  const plcColumns = [
    { key: "messageType", header: "Type", sortable: true },
    { key: "comment", header: "Message" },
    { 
      key: "messageDuration", 
      header: "Duration", 
      sortable: true,
      align: "right" as const,
      render: (value: number) => formatDuration(value),
    },
    { 
      key: "messageStart", 
      header: "Start Time",
      render: (value: string) => formatDateTime(value),
    },
  ];

  return (
    <Card className="mt-3 p-4 border-l-4 bg-muted/30" style={{ borderLeftColor: categoryConfig?.color }}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-lg font-semibold">{station.name}</h4>
            <Badge variant="secondary">{formatNumber(station.lossValue)} cars</Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Station detail with events and raw data
          </p>
        </div>
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={onClose}
          data-testid="button-close-station-detail"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-4">
        <Card className="p-3 bg-background">
          <p className="text-xs text-muted-foreground">Lost Cars</p>
          <p className="text-xl font-semibold tabular-nums">{formatNumber(station.lossValue)}</p>
        </Card>
        <Card className="p-3 bg-background">
          <p className="text-xs text-muted-foreground">Events</p>
          <p className="text-xl font-semibold tabular-nums">{events?.length ?? 0}</p>
        </Card>
        <Card className="p-3 bg-background">
          <p className="text-xs text-muted-foreground">Q-Stops</p>
          <p className="text-xl font-semibold tabular-nums">{qstops?.length ?? 0}</p>
        </Card>
      </div>

      <Tabs defaultValue="timeline" className="space-y-4">
        <TabsList>
          <TabsTrigger value="timeline" className="gap-2">
            <Clock className="h-4 w-4" />
            Timeline
          </TabsTrigger>
          <TabsTrigger value="qstops" className="gap-2">
            <AlertCircle className="h-4 w-4" />
            Q-Stops
          </TabsTrigger>
          <TabsTrigger value="plc" className="gap-2">
            <MessageSquare className="h-4 w-4" />
            PLC Messages
          </TabsTrigger>
        </TabsList>

        <TabsContent value="timeline">
          {eventsLoading ? (
            <TimelineSkeleton items={5} />
          ) : events && events.length > 0 ? (
            <Timeline events={events.slice(0, 10)} />
          ) : (
            <EmptyState
              variant="no-data"
              title="No events"
              description="No events recorded for this station."
            />
          )}
        </TabsContent>

        <TabsContent value="qstops">
          {qstopsLoading ? (
            <TableSkeleton rows={5} />
          ) : qstops && qstops.length > 0 ? (
            <DataTable 
              data={qstops.slice(0, 20)} 
              columns={qstopColumns}
              searchable
              searchPlaceholder="Search Q-stops..."
            />
          ) : (
            <EmptyState
              variant="no-data"
              title="No Q-stops"
              description="No quality stops recorded for this station."
            />
          )}
        </TabsContent>

        <TabsContent value="plc">
          {plcLoading ? (
            <TableSkeleton rows={5} />
          ) : plcMessages && plcMessages.length > 0 ? (
            <DataTable 
              data={plcMessages.slice(0, 20)} 
              columns={plcColumns}
              searchable
              searchPlaceholder="Search PLC messages..."
            />
          ) : (
            <EmptyState
              variant="no-data"
              title="No PLC messages"
              description="No PLC messages recorded for this station."
            />
          )}
        </TabsContent>
      </Tabs>
    </Card>
  );
}
