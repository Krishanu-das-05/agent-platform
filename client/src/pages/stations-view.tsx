import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ZONE_MAPPING } from "@/lib/domain";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { DashboardSkeleton } from "@/components/shared/skeleton-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useVariance } from "@/lib/variance-context";
import { cn } from "@/lib/utils";
import { X, Filter, ArrowLeft, Clock, Hash, ChevronRight } from "lucide-react";
import { StationBand } from "@/components/shared/station-band";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { format } from "date-fns";

interface StationSeverity {
  id: string;
  name: string;
  zone: string;
  downtimeMinutes: number;
  lostCars: number;
  eventCount: number;
  topType: string | null;
  severity: number;
  delta: number | null;
}

interface TrendDataPoint {
  date: string;
  planned: number;
  actual: number;
  delta: number;
}

interface PlcMessage {
  messageType?: string;
  messageText?: string;
  messageDuration?: number;
  messageStartDatetime?: string;
}

interface DowntimeBreakdown {
  type: string;
  value: number;
  color: string;
  percentage: number;
}

const zones = [
  { name: 'Fondsitze', stations: ['320', '321', '322', '323'] },
  { name: 'Lehnen', stations: ['324', '325', '326', '327'] },
  { name: 'Montage', stations: ['328', '329', '330', '331', '332'] },
  { name: 'Endmontage', stations: ['333', '334', '335', '336'] },
  { name: 'Prüfung', stations: ['337', '338', '339'] },
];

const BAR_COLORS = [
  "hsl(0, 72%, 51%)",
  "hsl(25, 95%, 53%)",
  "hsl(45, 93%, 47%)",
  "hsl(142, 71%, 45%)",
  "hsl(199, 89%, 48%)",
  "hsl(262, 83%, 58%)",
];

function getLossIntensityBg(severity?: number): string {
  if (!severity || severity === 0) return 'bg-muted';
  if (severity >= 0.7) return 'bg-red-500/20';
  if (severity >= 0.3) return 'bg-amber-500/20';
  return 'bg-green-500/20';
}

type StationMetricMode = 'minutes' | 'events';

function formatStationMetric(value: number, mode: StationMetricMode, t?: (key: string) => string): string {
  if (mode === 'events') {
    return `${value} ${value === 1 ? (t ? t('stations.event') : 'event') : (t ? t('stations.events_count') : 'events')}`;
  }
  return `${Math.round(value)}m`;
}

function formatDate(dateStr: string): string {
  try {
    return format(new Date(dateStr), "MMM d");
  } catch {
    return dateStr;
  }
}

function formatTime(dateStr: string): string {
  try {
    return format(new Date(dateStr), "HH:mm");
  } catch {
    return dateStr;
  }
}

export default function StationsView() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();

  const { 
    dayA, 
    dayB, 
    selectedStation, 
    setSelectedStation, 
    setSelectedDay, 
    setSelectedType, 
    setSelectedHour,
    selectedType,
    selectedHour,
    selectedDay,
    clearAllFilters,
    hasActiveFilters,
    compareReturnState,
    setCompareReturnState,
    isFromCompare,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
  } = useVariance();
  const [localSelectedStation, setLocalSelectedStation] = useState<string | null>(null);
  const [stationMetricMode, setStationMetricMode] = useState<StationMetricMode>('minutes');
  
  // Drill-down state for Loss Breakdown hierarchy
  interface DrillState {
    level: 0 | 1 | 2 | 3;
    parentType: string | null;
    path: Array<{ level: number; name: string }>;
    ancestors: {
      downtimeType?: string;
      classification2?: string;
      classification3?: string;
    };
  }
  const [drillState, setDrillState] = useState<DrillState>({
    level: 0,
    parentType: null,
    path: [],
    ancestors: {},
  });
  
  const activeStation = selectedStation || localSelectedStation;
  const activeFilterCount = [selectedType, selectedStation, selectedHour !== null, selectedDay].filter(Boolean).length;

  const buildFilterParams = () => {
    const params = new URLSearchParams();
    if (dayA) params.set("to", dayA);
    const fromDate = dayB || dayA;
    if (fromDate) params.set("from", fromDate);
    if (selectedType) params.set("type", selectedType);
    if (selectedHour !== null) params.set("hour", selectedHour.toString());
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };

  const filterParams = buildFilterParams();
  const stationsUrl = `/api/stations/severity?${filterParams}${dayB ? `&baseline=${dayB},${dayA}` : ''}`;
  
  const { data: stationsData, isLoading: stationsLoading } = useQuery<StationSeverity[]>({
    queryKey: ["/api/stations/severity", dayA, dayB, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(stationsUrl);
      if (!res.ok) throw new Error("Failed to fetch stations");
      return res.json();
    },
    enabled: !!dayA,
  });

  const trendUrl = `/api/trend?${filterParams}${activeStation ? `&stationId=${activeStation}` : ''}`;
  const { data: trendData, isLoading: trendLoading } = useQuery<TrendDataPoint[]>({
    queryKey: ["/api/trend", dayA, dayB, selectedType, selectedHour, activeStation, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(trendUrl);
      if (!res.ok) throw new Error("Failed to fetch trend data");
      return res.json();
    },
    enabled: !!dayA,
  });

  const eventsUrl = `/api/plc-messages?stationId=${activeStation}&${filterParams}`;
  const { data: eventsData, isLoading: eventsLoading } = useQuery<PlcMessage[]>({
    queryKey: ["/api/plc-messages", activeStation, dayA, dayB, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(eventsUrl);
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
    enabled: !!activeStation && !!dayA,
  });

  const downtimeUrl = `/api/downtime?${filterParams}${activeStation ? `&stationId=${activeStation}` : ''}`;
  const { data: downtimeData } = useQuery<Array<{ messageType: string; totalDuration: number; percentage: number }>>({
    queryKey: ["/api/downtime", dayA, dayB, selectedType, selectedHour, activeStation, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(downtimeUrl);
      if (!res.ok) throw new Error("Failed to fetch downtime data");
      return res.json();
    },
    enabled: !!dayA,
  });

  // Classification breakdown for drill-down
  interface ClassificationItem {
    name: string;
    durationHours: number;
    percentage: number;
    eventCount: number;
    color: string;
  }
  
  const buildClassificationParams = () => {
    const params = new URLSearchParams();
    const fromDate = dayB || dayA;
    if (fromDate) params.set("from", fromDate);
    if (dayA) params.set("to", dayA);
    if (activeStation) params.set("stationId", activeStation);
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    params.set("level", drillState.level.toString());
    params.set("parentType", drillState.parentType || "");
    if (drillState.ancestors.downtimeType) params.set("downtimeType", drillState.ancestors.downtimeType);
    if (drillState.ancestors.classification2) params.set("classification2", drillState.ancestors.classification2);
    if (drillState.ancestors.classification3) params.set("classification3", drillState.ancestors.classification3);
    return params.toString();
  };

  const { data: classificationData } = useQuery<ClassificationItem[]>({
    queryKey: ["/api/classification-breakdown", drillState.level, drillState.parentType, drillState.ancestors, filterParams, activeStation, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/classification-breakdown?${buildClassificationParams()}`);
      if (!res.ok) throw new Error("Failed to fetch classification data");
      return res.json();
    },
    enabled: drillState.level > 0 && drillState.parentType !== null && !!dayA,
  });

  // Drill-down handlers
  const handleDrillDown = (typeName: string) => {
    if (drillState.level === 0) {
      setDrillState({
        level: 1,
        parentType: typeName,
        path: [{ level: 1, name: typeName }],
        ancestors: { downtimeType: typeName },
      });
    } else if (drillState.level === 1 && classificationData && classificationData.length > 0) {
      setDrillState({
        level: 2,
        parentType: typeName,
        path: [...drillState.path, { level: 2, name: typeName }],
        ancestors: { ...drillState.ancestors, classification2: typeName },
      });
    } else if (drillState.level === 2 && classificationData && classificationData.length > 0) {
      setDrillState({
        level: 3,
        parentType: typeName,
        path: [...drillState.path, { level: 3, name: typeName }],
        ancestors: { ...drillState.ancestors, classification3: typeName },
      });
    }
  };

  const handleDrillUp = () => {
    if (drillState.level === 1) {
      setDrillState({ level: 0, parentType: null, path: [], ancestors: {} });
    } else if (drillState.level === 2) {
      setDrillState({
        level: 1,
        parentType: drillState.ancestors.downtimeType || null,
        path: drillState.path.slice(0, 1),
        ancestors: { downtimeType: drillState.ancestors.downtimeType },
      });
    } else if (drillState.level === 3) {
      setDrillState({
        level: 2,
        parentType: drillState.ancestors.classification2 || null,
        path: drillState.path.slice(0, 2),
        ancestors: { 
          downtimeType: drillState.ancestors.downtimeType,
          classification2: drillState.ancestors.classification2 
        },
      });
    }
  };

  const handleDrillReset = () => {
    setDrillState({ level: 0, parentType: null, path: [], ancestors: {} });
  };

  // Reset drill state when station changes
  const prevStationRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevStationRef.current !== activeStation) {
      if (drillState.level > 0) {
        setDrillState({ level: 0, parentType: null, path: [], ancestors: {} });
      }
      prevStationRef.current = activeStation;
    }
  }, [activeStation, drillState.level]);

  const filteredStations = useMemo(() => {
    if (!stationsData) return [];
    return stationsData.filter(s => {
      // Include stations 320-339 only (not NO_STATION)
      const id = parseInt(s.id);
      return id >= 320 && id <= 339;
    });
  }, [stationsData]);

  const unassignedStation = useMemo(() => {
    if (!stationsData) return null;
    return stationsData.find(s => s.id === "NO_STATION");
  }, [stationsData]);

  const selectedStationData = useMemo(() => {
    if (!activeStation || !stationsData) return null;
    // For NO_STATION, use the unassigned data
    if (activeStation === "NO_STATION") {
      const noStation = stationsData.find(s => s.id === "NO_STATION");
      return noStation || null;
    }
    return stationsData.find(s => s.id === activeStation);
  }, [activeStation, stationsData]);

  const recentEvents = useMemo(() => {
    if (!eventsData || !Array.isArray(eventsData)) return [];
    return eventsData
      .filter(e => e.messageStartDatetime && e.messageType)
      .sort((a, b) => {
        const dateA = new Date(a.messageStartDatetime || '').getTime();
        const dateB = new Date(b.messageStartDatetime || '').getTime();
        return dateB - dateA;
      })
      .slice(0, 8);
  }, [eventsData]);

  const lossBreakdown = useMemo((): DowntimeBreakdown[] => {
    if (!downtimeData || !Array.isArray(downtimeData)) return [];
    return downtimeData
      .sort((a, b) => b.totalDuration - a.totalDuration)
      .slice(0, 6)
      .map((item, index) => ({
        type: item.messageType,
        value: Math.round((item.totalDuration || 0) / 60),
        color: BAR_COLORS[index % BAR_COLORS.length],
        percentage: item.percentage,
      }));
  }, [downtimeData]);

  const totalLoss = useMemo(() => {
    return lossBreakdown.reduce((sum, item) => sum + item.value, 0);
  }, [lossBreakdown]);

  const { filteredTrendData, trendAverage } = useMemo(() => {
    if (!trendData || !Array.isArray(trendData) || trendData.length === 0) {
      return { filteredTrendData: [], trendAverage: 0 };
    }
    
    const withData = trendData.filter(d => d.delta > 0);
    const sorted = [...withData].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const last14 = sorted.slice(0, 14).reverse();
    
    const avg = last14.length > 0 
      ? last14.reduce((sum, d) => sum + d.delta, 0) / last14.length 
      : 0;
    
    return { filteredTrendData: last14, trendAverage: avg };
  }, [trendData]);

  const CustomTrendTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number; payload: TrendDataPoint }[]; label?: string }) => {
    if (active && payload && payload.length > 0) {
      const data = payload[0].payload;
      return (
        <div className="bg-popover border border-border rounded-md p-2 shadow-md text-xs">
          <div className="font-medium mb-1">{formatDate(data.date)}</div>
          <div className="space-y-0.5 text-muted-foreground">
            <div>{t('stations.delta')}: <span className="text-foreground font-medium">{Math.round(data.delta)} {t('stations.carsLost')}</span></div>
            <div>{t('stations.planned')}: <span className="text-foreground">{Math.round(data.planned)}</span></div>
            <div>{t('stations.actual')}: <span className="text-foreground">{Math.round(data.actual)}</span></div>
          </div>
        </div>
      );
    }
    return null;
  };

  const handleStationSelect = (stationId: string) => {
    if (activeStation === stationId) {
      setSelectedStation(null);
      setLocalSelectedStation(null);
    } else {
      setSelectedStation(stationId);
      setLocalSelectedStation(stationId);
    }
  };

  if (stationsLoading || !dayA) {
    return (
      <div className="px-4 py-6">
        <DashboardSkeleton />
      </div>
    );
  }

  return (
    <div className="px-4 py-6 space-y-6 h-full overflow-y-auto scrollbar-hidden" data-testid="stations-view">
      {isFromCompare && compareReturnState && (
        <div className="bg-blue-600/90 text-white rounded-md p-4 flex items-center justify-between gap-4" data-testid="return-to-compare-banner">
          <span className="font-medium">
            {
              dayA === compareReturnState.periodA?.to && dayB === compareReturnState.periodA?.from
                ? t('compare.viewingPeriodA')
                : dayA === compareReturnState.periodB?.to && dayB === compareReturnState.periodB?.from
                ? t('compare.viewingPeriodB')
                : t('compare.comparisonPeriod')
            }
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setLocation("/compare")}
              className="text-white hover:bg-white/20"
              data-testid="button-return-to-compare"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              {t('compare.returnToCompare')}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setCompareReturnState(null)}
              className="text-white hover:bg-white/20"
              data-testid="button-dismiss-banner"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      {hasActiveFilters && (
        <div className="flex items-center gap-2 flex-wrap p-2 bg-muted/30 rounded-md border border-border" data-testid="filter-bar">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">{t('filters.filters')}</span>
          
          {selectedDay && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-day">
              {t('filters.day')} {selectedDay}
              <button onClick={() => setSelectedDay(null)} className="ml-0.5" data-testid="clear-day">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          
          {selectedType && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-type">
              {t('filters.type')} {selectedType.length > 15 ? selectedType.slice(0, 15) + '...' : selectedType}
              <button onClick={() => setSelectedType(null)} className="ml-0.5" data-testid="clear-type">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          
          {selectedStation && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-station">
              {t('filters.station')} {selectedStation}
              <button onClick={() => { setSelectedStation(null); setLocalSelectedStation(null); }} className="ml-0.5" data-testid="clear-station">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          
          {selectedHour !== null && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-hour">
              {t('filters.hour')} {selectedHour.toString().padStart(2, '0')}:00
              <button onClick={() => setSelectedHour(null)} className="ml-0.5" data-testid="clear-hour">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          
          {activeFilterCount > 1 && (
            <Button variant="ghost" size="sm" onClick={clearAllFilters} className="text-xs h-6 px-2 ml-auto" data-testid="clear-all">
              {t('filters.clearAll')}
            </Button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold">{t('stations.title')}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t('stations.productionLine')} • {dayB ? `${dayB} - ${dayA}` : dayA}
          </p>
        </div>
        
        <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-md" data-testid="station-metric-toggle">
          <button
            onClick={() => setStationMetricMode('minutes')}
            className={cn(
              "px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1",
              stationMetricMode === 'minutes'
                ? "bg-background shadow-sm font-medium"
                : "text-muted-foreground hover:text-foreground"
            )}
            data-testid="metric-minutes"
          >
            <Clock className="h-3.5 w-3.5" />
            {t('stations.minutes')}
          </button>
          <button
            onClick={() => setStationMetricMode('events')}
            className={cn(
              "px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1",
              stationMetricMode === 'events'
                ? "bg-background shadow-sm font-medium"
                : "text-muted-foreground hover:text-foreground"
            )}
            data-testid="metric-events"
          >
            <Hash className="h-3.5 w-3.5" />
            {t('stations.events_label')}
          </button>
        </div>
      </div>

      <div className="bg-card p-4 rounded-md border border-border" data-testid="zone-strip">
        <StationBand
          stations={filteredStations.map(s => ({
            id: s.id,
            lostCars: s.lostCars,
            downtimeMinutes: s.downtimeMinutes,
            severity: s.severity,
            zone: s.zone,
            topType: s.topType,
          }))}
          selectedStation={activeStation}
          onStationSelect={handleStationSelect}
          showBreadcrumb={!!activeStation}
        />
      </div>

      {unassignedStation && unassignedStation.eventCount > 0 && (
        <button
          onClick={() => handleStationSelect("NO_STATION")}
          className={cn(
            "w-full bg-amber-950/20 border border-amber-600/30 p-4 rounded-md text-left hover-elevate transition-all cursor-pointer",
            activeStation === "NO_STATION" && "ring-2 ring-amber-500 border-amber-500"
          )}
          data-testid="unassigned-station-section"
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-amber-400">{t('stations.unassignedDowntime')}</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {t('stations.unassignedDescription')}
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-semibold">
                {formatStationMetric(
                  stationMetricMode === 'events' ? unassignedStation.eventCount : unassignedStation.downtimeMinutes,
                  stationMetricMode,
                  t
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {unassignedStation.eventCount.toLocaleString()} {t('stations.events_count')}
              </div>
            </div>
          </div>
        </button>
      )}

      <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-7 gap-2" data-testid="station-grid">
        {filteredStations.map(station => {
          const isSelected = activeStation === station.id;
          const displayValue = stationMetricMode === 'events' ? station.eventCount : station.downtimeMinutes;
          
          return (
            <button
              key={station.id}
              onClick={() => handleStationSelect(station.id)}
              className={cn(
                "p-3 rounded border border-border hover-elevate transition-all text-left",
                isSelected && "ring-2 ring-primary border-primary",
                getLossIntensityBg(station.severity)
              )}
              data-testid={`station-card-${station.id}`}
            >
              <div className="font-medium text-sm">{station.id}</div>
              <div className="text-xs text-muted-foreground">{ZONE_MAPPING[station.id] || station.zone}</div>
              <div className="text-sm font-medium mt-1">{formatStationMetric(displayValue, stationMetricMode, t)}</div>
              <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden">
                <div 
                  className={cn(
                    "h-full rounded-full",
                    station.severity >= 0.7 ? "bg-red-500" : 
                    station.severity >= 0.3 ? "bg-amber-500" : "bg-green-500"
                  )}
                  style={{ width: `${Math.min(station.severity * 100, 100)}%` }}
                />
              </div>
            </button>
          );
        })}
        {filteredStations.length === 0 && (
          <div className="col-span-full p-6 text-center text-muted-foreground">
            {t('stations.noStationDataRange')}
          </div>
        )}
      </div>

      {activeStation && selectedStationData && (
        <div className="space-y-4" data-testid="station-detail-section">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">
              {activeStation === "NO_STATION" ? (
                <>
                  {t('stations.unassignedDetails')}
                  <span className="text-sm text-muted-foreground ml-2">
                    ({t('stations.unassignedDetailsNote')})
                  </span>
                </>
              ) : (
                <>
                  {t('stations.stationDetails', { id: activeStation })}
                  <span className="text-sm text-muted-foreground ml-2">
                    ({ZONE_MAPPING[activeStation] || selectedStationData.zone})
                  </span>
                </>
              )}
            </h2>
            <button
              onClick={() => handleStationSelect(activeStation)}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              data-testid="button-clear-selection"
            >
              {t('stations.clearSelection')}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card data-testid="chart-station-trend">
              <CardHeader className="py-3 gap-0">
                <CardTitle className="text-base">
                  {activeStation === "NO_STATION" ? t('stations.unassignedTrend') : t('stations.stationTrend', { id: activeStation })}
                </CardTitle>
                <CardDescription className="text-xs">{t('stations.dayLossTrend')}</CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                {trendLoading ? (
                  <Skeleton className="h-48 w-full" />
                ) : filteredTrendData && filteredTrendData.length > 0 ? (
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={filteredTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                        <XAxis 
                          dataKey="date" 
                          tickFormatter={formatDate}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          interval="preserveStartEnd"
                        />
                        <YAxis 
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          domain={[0, 'auto']}
                          tickFormatter={(value) => `${Math.round(value)}`}
                        />
                        <RechartsTooltip content={<CustomTrendTooltip />} />
                        {trendAverage > 0 && (
                          <ReferenceLine 
                            y={trendAverage} 
                            stroke="hsl(var(--muted-foreground))" 
                            strokeDasharray="3 3"
                            strokeOpacity={0.5}
                          />
                        )}
                        <Bar 
                          dataKey="delta" 
                          fill="hsl(var(--primary))" 
                          radius={[2, 2, 0, 0]}
                          maxBarSize={40}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
                    {t('stations.noTrendData')}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card data-testid="chart-loss-breakdown">
              <CardHeader className="py-3 gap-0">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {drillState.level === 0 ? t('stations.lossBreakdown') : t('stations.classificationBreakdown')}
                  </CardTitle>
                  {drillState.level > 0 && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleDrillUp}
                      className="h-6 px-2 text-xs"
                      data-testid="button-drill-up"
                    >
                      <ArrowLeft className="h-3 w-3 mr-1" />
                      {t('stations.back')}
                    </Button>
                  )}
                </div>
                {drillState.level > 0 ? (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1 flex-wrap">
                    <button 
                      onClick={handleDrillReset} 
                      className="hover:text-foreground hover:underline"
                      data-testid="button-drill-reset"
                    >
                      {t('stations.types')}
                    </button>
                    {drillState.path.map((p, i) => (
                      <span key={i} className="flex items-center gap-1">
                        <ChevronRight className="h-3 w-3" />
                        <span className={i === drillState.path.length - 1 ? "text-foreground font-medium" : ""}>
                          {p.name.length > 20 ? p.name.slice(0, 20) + '...' : p.name}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <CardDescription className="text-xs">
                    {t('stations.drillIntoClassification', { total: Math.round(totalLoss).toString() })}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent className="pt-0">
                {drillState.level === 0 ? (
                  // Show root level downtime types
                  lossBreakdown.length > 0 ? (
                    <div className="space-y-3" data-testid="loss-breakdown-bars">
                      {lossBreakdown.map((item, index) => (
                        <button 
                          key={index} 
                          className="w-full space-y-1 text-left hover:bg-muted/50 rounded-md p-1 -m-1 transition-colors cursor-pointer"
                          onClick={() => handleDrillDown(item.type)}
                          data-testid={`loss-bar-${index}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div 
                                className="w-2 h-2 rounded-full flex-shrink-0" 
                                style={{ backgroundColor: item.color }} 
                              />
                              <span className="text-xs truncate" title={item.type}>
                                {item.type}
                              </span>
                              <ChevronRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {Math.round(item.value)}m
                              </span>
                              <span 
                                className="text-xs font-medium tabular-nums w-10 text-right"
                                data-testid={`loss-percentage-${index}`}
                              >
                                {item.percentage.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ 
                                width: `${Math.min(item.percentage, 100)}%`,
                                backgroundColor: item.color 
                              }}
                              data-testid={`loss-progress-${index}`}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
                      {t('stations.noBreakdownData')}
                    </div>
                  )
                ) : (
                  // Show classification drill-down data
                  classificationData && classificationData.length > 0 ? (
                    <div className="space-y-3" data-testid="classification-breakdown-bars">
                      {classificationData.slice(0, 8).map((item, index) => (
                        <button 
                          key={index} 
                          className={cn(
                            "w-full space-y-1 text-left rounded-md p-1 -m-1 transition-colors",
                            drillState.level < 3 ? "hover:bg-muted/50 cursor-pointer" : "cursor-default"
                          )}
                          onClick={() => drillState.level < 3 && handleDrillDown(item.name)}
                          disabled={drillState.level >= 3}
                          data-testid={`classification-bar-${index}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div 
                                className="w-2 h-2 rounded-full flex-shrink-0" 
                                style={{ backgroundColor: item.color }} 
                              />
                              <span className="text-xs truncate" title={item.name}>
                                {item.name}
                              </span>
                              {drillState.level < 3 && (
                                <ChevronRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {Math.round(item.durationHours * 60)}m
                              </span>
                              <span className="text-xs font-medium tabular-nums w-10 text-right">
                                {item.percentage.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ 
                                width: `${Math.min(item.percentage, 100)}%`,
                                backgroundColor: item.color 
                              }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="h-32 flex items-center justify-center text-muted-foreground text-sm">
                      {t('stations.noClassificationData')}
                    </div>
                  )
                )}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="event-timeline">
            <CardHeader className="py-3 gap-0">
              <CardTitle className="text-base">{t('stations.recentEvents')}</CardTitle>
              <CardDescription className="text-xs">
                {activeStation === "NO_STATION" ? t('stations.plcRequireStation') : t('stations.stationActivity', { id: activeStation })}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {activeStation === "NO_STATION" ? (
                <div className="py-6 text-center text-muted-foreground text-sm">
                  <div className="text-amber-400 mb-2">{t('stations.noStationSpecificEvents')}</div>
                  <div className="text-xs">{t('stations.plcQstopNote')}<br/>{t('stations.useContextPanel')}</div>
                </div>
              ) : eventsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map(i => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : recentEvents.length > 0 ? (
                <div className="space-y-3">
                  {recentEvents.map((event, i) => (
                    <div 
                      key={i} 
                      className="flex items-start gap-3 text-sm"
                      data-testid={`event-item-${i}`}
                    >
                      <div className="w-1 h-10 bg-border rounded flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{event.messageType || t('header.unknown')}</div>
                        <div className="text-xs text-muted-foreground">
                          {event.messageStartDatetime && formatTime(event.messageStartDatetime)}
                          {event.messageDuration && ` • ${Math.round(event.messageDuration)}min`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-muted-foreground text-sm">
                  {t('stations.noRecentEvents')}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
