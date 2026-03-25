import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useVariance } from "@/lib/variance-context";
import { ZONE_MAPPING } from "@/lib/domain";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { 
  Lightbulb, 
  Factory, 
  Clock, 
  AlertTriangle, 
  X, 
  Filter,
  Target,
  TrendingDown,
  Wrench,
  CheckCircle2,
  Activity,
  Gauge
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Cell,
  Tooltip as RechartsTooltip,
  PieChart,
  Pie,
} from "recharts";
import type { CompareResult, DowntimeBreakdown, StationData } from "@shared/schema";
import { ChevronLeft, ChevronRight } from "lucide-react";

type BaselineOption = "plan" | "yesterday" | "lastWeek";

const baselineIds: BaselineOption[] = ["plan", "yesterday", "lastWeek"];

const baselineLabelKeys: Record<BaselineOption, string> = {
  plan: "insights.vsPlan",
  yesterday: "insights.vsYesterday",
  lastWeek: "insights.vsLastWeek",
};

function getPeriodsForBaseline(baseline: BaselineOption, dayA: string): { aFrom: string; aTo: string; bFrom: string; bTo: string; isPlanMode: boolean } {
  const currentDate = dayA;
  const getDateOffset = (dateStr: string, days: number) => {
    const d = new Date(dateStr);
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  };
  
  if (baseline === "plan") {
    return { aFrom: currentDate, aTo: currentDate, bFrom: currentDate, bTo: currentDate, isPlanMode: true };
  } else if (baseline === "yesterday") {
    return { aFrom: getDateOffset(currentDate, -1), aTo: getDateOffset(currentDate, -1), bFrom: currentDate, bTo: currentDate, isPlanMode: false };
  } else {
    return { aFrom: getDateOffset(currentDate, -7), aTo: getDateOffset(currentDate, -1), bFrom: currentDate, bTo: currentDate, isPlanMode: false };
  }
}

const actionKeyMap: Record<string, string> = {
  "Organisation": "insights.actionOrganisation",
  "Technik": "insights.actionTechnik",
  "Kleinausfall": "insights.actionKleinausfall",
  "Qualität": "insights.actionQualitaet",
  "Materialversorgung": "insights.actionMaterialversorgung",
  "Unbekannt": "insights.actionUnbekannt",
  "StillstandGesteuert": "insights.actionStillstandGesteuert",
};

function getPriorityKey(minutes: number): { key: string; color: string } {
  if (minutes >= 60) return { key: "critical", color: "text-destructive" };
  if (minutes >= 30) return { key: "high", color: "text-orange-500" };
  if (minutes >= 15) return { key: "medium", color: "text-amber-500" };
  return { key: "low", color: "text-muted-foreground" };
}

interface ContextSummaryResponse {
  downtimeByType: { type: string; durationHours: number; percentage: number; color: string }[];
  hourlyDistribution: { hour: number; durationMinutes: number; eventCount: number }[];
  summary: {
    dominantDriver: { name: string; share: number };
    mainStation: { id: string; share: number };
    peakWindow: { hour: string; share: number };
    totalDowntimeHours: number;
    eventCount: number;
  };
}

interface HotspotEntry {
  station: string;
  zone: string;
  issueType: string;
  minutes: number;
  priorityKey: string;
  priorityColor: string;
  actionKey: string;
}

interface DateRangeData {
  kpi: { from: string; to: string } | null;
  downtime: { from: string; to: string } | null;
  recommended: { from: string; to: string };
}

interface ParetoDrillPath {
  level: number;
  parentType: string | null;
  path: { level: number; name: string }[];
  ancestors: {
    downtimeType?: string;
    classification2?: string;
    classification3?: string;
  };
}

interface ClassificationItem {
  name: string;
  durationHours: number;
  percentage: number;
  eventCount: number;
  color: string;
}

export default function InsightsView() {
  const { t } = useTranslation();
  const { 
    setSelectedStation, 
    setSelectedType, 
    setSelectedDay,
    setSelectedHour,
    selectedStation,
    selectedType,
    selectedDay,
    selectedHour,
    clearAllFilters,
    hasActiveFilters,
    dayA,
    dayB,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
  } = useVariance();
  const [baseline, setBaseline] = useState<BaselineOption>("plan");
  
  const [paretoDrill, setParetoDrill] = useState<ParetoDrillPath>({
    level: 0,
    parentType: null,
    path: [],
    ancestors: {},
  });
  const activeFilterCount = [selectedType, selectedStation, selectedHour !== null, selectedDay].filter(Boolean).length;

  const { data: dateRangeData } = useQuery<DateRangeData>({
    queryKey: ["/api/date-range"],
  });

  const validatedDayA = useMemo(() => {
    const latestAvailable = dateRangeData?.kpi?.to || new Date().toISOString().split("T")[0];
    if (!dayA) return latestAvailable;
    if (dateRangeData?.kpi) {
      if (dayA > dateRangeData.kpi.to) return dateRangeData.kpi.to;
      if (dayA < dateRangeData.kpi.from) return dateRangeData.kpi.from;
    }
    return dayA;
  }, [dayA, dateRangeData]);

  const effectiveDayA = validatedDayA;
  const periods = getPeriodsForBaseline(baseline, effectiveDayA);
  
  const buildFilterParams = (from: string, to: string) => {
    const params = new URLSearchParams();
    params.set("from", from);
    params.set("to", to);
    if (selectedStation) params.set("stationId", selectedStation);
    if (selectedType) params.set("type", selectedType);
    if (selectedHour !== null) params.set("hour", selectedHour.toString());
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };

  const contextQueryParams = new URLSearchParams();
  if (dayA) contextQueryParams.set("from", dayB || dayA);
  if (dayA) contextQueryParams.set("to", dayA);
  if (selectedStation) contextQueryParams.set("stationId", selectedStation);
  if (selectedType) contextQueryParams.set("type", selectedType);
  if (selectedHour !== null) contextQueryParams.set("hour", selectedHour.toString());
  if (includePlanned) contextQueryParams.set("includePlanned", "true");
  if (includeAbnehmer === false) contextQueryParams.set("includeAbnehmer", "false");
  if (includeZubringer === false) contextQueryParams.set("includeZubringer", "false");

  const filterParams = buildFilterParams(periods.bFrom, periods.bTo);
  
  const buildCompareParams = () => {
    const params = new URLSearchParams();
    params.set("aFrom", periods.aFrom);
    params.set("aTo", periods.aTo);
    params.set("bFrom", periods.bFrom);
    params.set("bTo", periods.bTo);
    if (selectedStation) params.set("stationId", selectedStation);
    if (selectedType) params.set("type", selectedType);
    if (selectedHour !== null) params.set("hour", selectedHour.toString());
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };
  
  const compareUrl = `/api/compare?${buildCompareParams()}`;
  
  const { data: compareData, isLoading: compareLoading } = useQuery<CompareResult>({
    queryKey: ["/api/compare", effectiveDayA, baseline, selectedStation, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(compareUrl);
      if (!res.ok) throw new Error("Failed to fetch compare data");
      return res.json();
    },
    enabled: !!dateRangeData,
  });

  const { data: contextData } = useQuery<ContextSummaryResponse>({
    queryKey: ["/api/context-summary", dayA, dayB, selectedStation, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/context-summary?${contextQueryParams.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch context summary");
      return res.json();
    },
    enabled: !!dayA,
  });

  const { data: downtimeData } = useQuery<DowntimeBreakdown[]>({
    queryKey: ["/api/downtime", periods.bFrom, periods.bTo, selectedStation, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/downtime?${buildFilterParams(periods.bFrom, periods.bTo)}`);
      if (!res.ok) throw new Error("Failed to fetch downtime data");
      return res.json();
    },
  });

  const { data: stationData } = useQuery<StationData[]>({
    queryKey: ["/api/stations/all", periods.bFrom, periods.bTo, selectedStation, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/stations/all?${buildFilterParams(periods.bFrom, periods.bTo)}`);
      if (!res.ok) throw new Error("Failed to fetch station data");
      return res.json();
    },
  });

  const buildClassificationParams = () => {
    const params = new URLSearchParams();
    params.set("from", periods.bFrom);
    params.set("to", periods.bTo);
    if (paretoDrill.parentType) params.set("parentType", paretoDrill.parentType);
    if (paretoDrill.level > 0) params.set("level", paretoDrill.level.toString());
    if (paretoDrill.ancestors.downtimeType) params.set("downtimeType", paretoDrill.ancestors.downtimeType);
    if (paretoDrill.ancestors.classification2) params.set("classification2", paretoDrill.ancestors.classification2);
    if (paretoDrill.ancestors.classification3) params.set("classification3", paretoDrill.ancestors.classification3);
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };

  const { data: classificationData } = useQuery<ClassificationItem[]>({
    queryKey: ["/api/classification-breakdown", paretoDrill.level, paretoDrill.parentType, paretoDrill.ancestors, periods.bFrom, periods.bTo, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/classification-breakdown?${buildClassificationParams()}`);
      if (!res.ok) throw new Error("Failed to fetch classification data");
      return res.json();
    },
    enabled: paretoDrill.level > 0 && paretoDrill.parentType !== null && !!dateRangeData,
  });

  const handleParetoDrillDown = (typeName: string) => {
    if (paretoDrill.level === 0) {
      setParetoDrill({
        level: 1,
        parentType: typeName,
        path: [{ level: 1, name: typeName }],
        ancestors: { downtimeType: typeName },
      });
    } else if (paretoDrill.level === 1 && classificationData && classificationData.length > 0) {
      setParetoDrill({
        level: 2,
        parentType: typeName,
        path: [...paretoDrill.path, { level: 2, name: typeName }],
        ancestors: { ...paretoDrill.ancestors, classification2: typeName },
      });
    } else if (paretoDrill.level === 2 && classificationData && classificationData.length > 0) {
      setParetoDrill({
        level: 3,
        parentType: typeName,
        path: [...paretoDrill.path, { level: 3, name: typeName }],
        ancestors: { ...paretoDrill.ancestors, classification3: typeName },
      });
    }
  };

  const handleParetoDrillUp = () => {
    if (paretoDrill.level === 1) {
      setParetoDrill({ level: 0, parentType: null, path: [], ancestors: {} });
    } else if (paretoDrill.level === 2) {
      const newPath = paretoDrill.path.slice(0, 1);
      const newParentType = newPath[0]?.name || null;
      setParetoDrill({
        level: 1,
        parentType: newParentType,
        path: newPath,
        ancestors: { downtimeType: newParentType || undefined },
      });
    } else if (paretoDrill.level === 3) {
      const newPath = paretoDrill.path.slice(0, 2);
      const newParentType = newPath[1]?.name || null;
      const downtimeType = newPath[0]?.name;
      setParetoDrill({
        level: 2,
        parentType: newParentType,
        path: newPath,
        ancestors: { downtimeType, classification2: newParentType || undefined },
      });
    }
  };

  const handleParetoDrillReset = () => {
    setParetoDrill({ level: 0, parentType: null, path: [], ancestors: {} });
  };

  const totalDowntimeMinutes = useMemo(() => {
    if (contextData?.summary?.totalDowntimeHours) {
      return Math.round(contextData.summary.totalDowntimeHours * 60);
    }
    if (downtimeData && downtimeData.length > 0) {
      return Math.round(downtimeData.reduce((sum, d) => sum + ((d.totalDuration || 0) / 60), 0));
    }
    return 0;
  }, [contextData, downtimeData]);

  const totalLostCars = useMemo(() => {
    if (periods.isPlanMode && compareData?.periodB?.kpi?.delta) {
      return Math.abs(compareData.periodB.kpi.delta);
    }
    if (downtimeData && downtimeData.length > 0) {
      return Math.round(downtimeData.reduce((sum, d) => sum + (d.lostCars || 0), 0));
    }
    return 0;
  }, [compareData, downtimeData, periods.isPlanMode]);

  const actionableSummary = useMemo(() => {
    const mainDriver = contextData?.summary?.dominantDriver?.name || "Unknown";
    const rawStation = contextData?.summary?.mainStation?.id;
    const mainStation = rawStation && rawStation !== "Unknown" && /^\d{3}$/.test(rawStation) ? rawStation : null;
    const mainZone = mainStation ? (ZONE_MAPPING[mainStation] || "Unknown Zone") : null;
    const peakHour = contextData?.summary?.peakWindow?.hour || "10:00";
    const eventCount = contextData?.summary?.eventCount || 0;

    let conclusion = "";
    if (totalDowntimeMinutes > 120) {
      conclusion = t('insights.significantLosses', { minutes: totalDowntimeMinutes, cars: totalLostCars });
    } else if (totalDowntimeMinutes > 60) {
      conclusion = t('insights.moderateLosses', { minutes: totalDowntimeMinutes });
    } else if (totalDowntimeMinutes > 0) {
      conclusion = t('insights.minorLosses', { minutes: totalDowntimeMinutes });
    } else {
      conclusion = t('insights.noSignificantDowntime');
    }

    let keyInsight = "";
    if (mainDriver && mainDriver !== "Unknown" && mainStation) {
      keyInsight = t('insights.driverAtStation', { driver: mainDriver, station: mainStation, zone: mainZone, hour: peakHour });
    } else if (mainDriver && mainDriver !== "Unknown") {
      keyInsight = t('insights.dominantCategory', { driver: mainDriver });
    } else if (mainStation) {
      keyInsight = t('insights.stationConcentration', { station: mainStation, zone: mainZone });
    } else {
      keyInsight = t('insights.reviewPatterns');
    }

    return { conclusion, keyInsight, mainDriver, mainStation, mainZone, peakHour, eventCount };
  }, [contextData, totalDowntimeMinutes, totalLostCars, t]);

  const hotspots = useMemo((): HotspotEntry[] => {
    const entries: HotspotEntry[] = [];
    
    if (stationData && stationData.length > 0) {
      const stationsWithLosses = stationData
        .filter(station => station.lossValue > 0 && station.eventCount > 0)
        .sort((a, b) => b.lossValue - a.lossValue)
        .slice(0, 8);
      
      if (stationsWithLosses.length > 0) {
        stationsWithLosses.forEach(station => {
          const topType = station.topReason || "Unknown";
          const lostMinutes = Math.round(station.lossValue * 1.1);
          const priority = getPriorityKey(lostMinutes);
          
          entries.push({
            station: station.id,
            zone: ZONE_MAPPING[station.id] || station.area || "Unknown",
            issueType: topType,
            minutes: lostMinutes,
            priorityKey: priority.key,
            priorityColor: priority.color,
            actionKey: actionKeyMap[topType] || "insights.actionDefault",
          });
        });
        return entries;
      }
    }
    
    if (downtimeData && downtimeData.length > 0) {
      const rawStation = contextData?.summary?.mainStation?.id;
      const validStation = rawStation && rawStation !== "Unknown" && /^\d{3}$/.test(rawStation) ? rawStation : null;
      const fallbackStation = validStation || "All Stations";
      const fallbackZone = validStation ? (ZONE_MAPPING[validStation] || "Multiple") : "All Zones";
      
      downtimeData
        .filter(item => (item.totalDuration || 0) > 0)
        .sort((a, b) => (b.totalDuration || 0) - (a.totalDuration || 0))
        .slice(0, 8)
        .forEach(item => {
          const minutes = Math.round((item.totalDuration || 0) / 60);
          const priority = getPriorityKey(minutes);
          entries.push({
            station: fallbackStation,
            zone: fallbackZone,
            issueType: item.messageType || "Unknown",
            minutes,
            priorityKey: priority.key,
            priorityColor: priority.color,
            actionKey: actionKeyMap[item.messageType || ""] || "insights.actionDefault",
          });
        });
    }

    return entries;
  }, [stationData, downtimeData, contextData]);

  const topActions = useMemo(() => {
    const actions: { id: string; textKey: string; textParams?: Record<string, string | number>; rawText?: string; priorityKey: string; type: "station" | "type" | "general"; target?: string }[] = [];
    
    if (actionableSummary.mainStation && actionableSummary.mainStation !== "Unknown") {
      actions.push({
        id: "station",
        textKey: "insights.inspectStation",
        textParams: {
          station: actionableSummary.mainStation,
          zone: actionableSummary.mainZone || "",
          share: contextData?.summary?.mainStation?.share?.toFixed(0) || 'N/A',
        },
        priorityKey: "high",
        type: "station",
        target: actionableSummary.mainStation
      });
    }

    if (actionableSummary.mainDriver && actionableSummary.mainDriver !== "Unknown") {
      const actionTranslationKey = actionKeyMap[actionableSummary.mainDriver] || "insights.actionDefault";
      actions.push({
        id: "type",
        rawText: `${actionableSummary.mainDriver}: ${t(actionTranslationKey)}`,
        textKey: "",
        priorityKey: "high",
        type: "type",
        target: actionableSummary.mainDriver
      });
    }

    const peakHourNum = parseInt(actionableSummary.peakHour?.split(':')?.[0] || "10");
    actions.push({
      id: "peak",
      textKey: "insights.focusOnWindow",
      textParams: { from: peakHourNum, to: (peakHourNum + 2) % 24 },
      priorityKey: "medium",
      type: "general"
    });

    if (hotspots.length > 1) {
      const criticalCount = hotspots.filter(h => h.priorityKey === "critical").length;
      if (criticalCount > 0) {
        actions.push({
          id: "critical",
          textKey: criticalCount > 1 ? "insights.addressCritical_plural" : "insights.addressCritical",
          textParams: { count: criticalCount },
          priorityKey: "critical",
          type: "general"
        });
      }
    }

    actions.push({
      id: "handover",
      textKey: "insights.reviewHandover",
      priorityKey: "standard",
      type: "general"
    });

    return actions.slice(0, 5);
  }, [actionableSummary, contextData, hotspots, t]);

  const [, setLocation] = useLocation();

  const handleStationClick = (stationId: string) => {
    setSelectedStation(stationId);
    setLocation("/stations");
  };

  const handleTypeClick = (type: string) => {
    setSelectedType(type);
  };

  if (compareLoading) {
    return (
      <div className="px-6 py-6 space-y-6" data-testid="insights-view-loading">
        <Skeleton className="h-8 w-48" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-24" />
        </div>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="px-6 py-6 space-y-6 h-full overflow-y-auto scrollbar-hidden" data-testid="insights-view">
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
              <button onClick={() => setSelectedStation(null)} className="ml-0.5" data-testid="clear-station">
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

      <div>
        <h1 className="text-2xl font-bold" data-testid="insights-header">{t('insights.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {periods.bFrom === periods.bTo ? periods.bFrom : `${periods.bFrom} to ${periods.bTo}`}
        </p>
      </div>

      <div className="flex gap-2 flex-wrap" data-testid="baseline-toggle">
        {baselineIds.map(id => (
          <Button
            key={id}
            variant={baseline === id ? "default" : "secondary"}
            size="sm"
            onClick={() => setBaseline(id)}
            data-testid={`baseline-${id}`}
          >
            {t(baselineLabelKeys[id])}
          </Button>
        ))}
      </div>

      <Card className="ring-1 ring-primary/20" data-testid="actionable-summary-card">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="flex flex-col items-center justify-center p-4 bg-muted/30 rounded-md">
              <Clock className="h-6 w-6 text-destructive mb-2" />
              <div className="text-3xl font-bold text-destructive tabular-nums" data-testid="total-downtime-minutes">
                {totalDowntimeMinutes}
              </div>
              <div className="text-sm text-muted-foreground">{t('insights.minutesLost')}</div>
            </div>
            
            <div className="flex flex-col items-center justify-center p-4 bg-muted/30 rounded-md">
              <TrendingDown className="h-6 w-6 text-orange-500 mb-2" />
              <div className="text-3xl font-bold text-orange-500 tabular-nums" data-testid="total-lost-cars">
                {totalLostCars}
              </div>
              <div className="text-sm text-muted-foreground">{t('insights.unitsMissed')}</div>
            </div>
            
            <div className="flex flex-col items-center justify-center p-4 bg-muted/30 rounded-md">
              <AlertTriangle className="h-6 w-6 text-amber-500 mb-2" />
              <div className="text-3xl font-bold text-amber-500 tabular-nums" data-testid="total-events">
                {actionableSummary.eventCount}
              </div>
              <div className="text-sm text-muted-foreground">{t('units.events')}</div>
            </div>
          </div>
          
          <div className="mt-6 space-y-3">
            <div className="flex items-start gap-2">
              <Target className="h-4 w-4 mt-1 text-primary flex-shrink-0" />
              <p className="text-sm" data-testid="summary-conclusion">
                <span className="font-medium">{t('insights.summary')}</span>
                {actionableSummary.conclusion}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <Lightbulb className="h-4 w-4 mt-1 text-amber-500 flex-shrink-0" />
              <p className="text-sm" data-testid="summary-insight">
                <span className="font-medium">{t('insights.keyInsight')}</span>
                {actionableSummary.keyInsight}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card data-testid="pareto-chart">
          <CardHeader className="py-3 gap-0">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  {t('insights.lossBreakdownPareto')}
                </CardTitle>
                <CardDescription className="text-xs">
                  {paretoDrill.level > 0 
                    ? t('insights.classificationLevel', { level: paretoDrill.level + 1 })
                    : t('insights.topDowntimeCategories')}
                </CardDescription>
              </div>
              {paretoDrill.level > 0 && (
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={handleParetoDrillUp}
                  data-testid="pareto-drill-up"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
            </div>
            {paretoDrill.level > 0 && (
              <div className="flex items-center gap-1 text-xs mt-2">
                <button 
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  onClick={handleParetoDrillReset}
                  data-testid="pareto-breadcrumb-root"
                >
                  {t('insights.types')}
                </button>
                {paretoDrill.path.map((item, index) => (
                  <span key={index} className="flex items-center gap-1">
                    <ChevronRight className="h-3 w-3 text-muted-foreground" />
                    <span className={index === paretoDrill.path.length - 1 ? "text-foreground" : "text-muted-foreground"}>
                      {item.name}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent>
            {paretoDrill.level === 0 ? (
              contextData?.downtimeByType && contextData.downtimeByType.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart 
                      data={contextData.downtimeByType.slice(0, 6)} 
                      layout="vertical" 
                      margin={{ top: 5, right: 30, left: 100, bottom: 5 }}
                      onClick={(state: { activePayload?: Array<{ payload: Record<string, string | number> }> } | null) => {
                        if (state && state.activePayload && state.activePayload[0]) {
                          const typeName = state.activePayload[0].payload.type as string;
                          handleParetoDrillDown(typeName);
                        }
                      }}
                    >
                      <XAxis type="number" tickFormatter={(v) => `${v.toFixed(0)}h`} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                      <YAxis 
                        type="category" 
                        dataKey="type" 
                        tick={{ fontSize: 11, fill: "hsl(var(--foreground))" }} 
                        axisLine={false} 
                        tickLine={false}
                        width={95}
                      />
                      <RechartsTooltip 
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-popover border border-border rounded-md p-2 shadow-md text-xs">
                                <div className="font-medium">{data.type}</div>
                                <div className="text-muted-foreground mt-1">
                                  {t('insights.duration', { hours: data.durationHours.toFixed(1), percentage: data.percentage.toFixed(1) })}
                                </div>
                                <div className="text-primary mt-1">{t('insights.clickToDrillDown')}</div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Bar 
                        dataKey="durationHours" 
                        radius={[0, 4, 4, 0]}
                        maxBarSize={24}
                        cursor="pointer"
                      >
                        {contextData.downtimeByType.slice(0, 6).map((entry, index) => (
                          <Cell 
                            key={`cell-${index}`} 
                            fill={entry.color}
                            data-testid={`pareto-bar-${entry.type.replace(/\s+/g, '-')}`}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-muted-foreground text-sm">
                  {t('insights.noBreakdownData')}
                </div>
              )
            ) : (
              classificationData && classificationData.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart 
                      data={classificationData.slice(0, 6)} 
                      layout="vertical" 
                      margin={{ top: 5, right: 30, left: 100, bottom: 5 }}
                      onClick={(state: { activePayload?: Array<{ payload: Record<string, string | number> }> } | null) => {
                        if (paretoDrill.level < 3 && state && state.activePayload && state.activePayload[0]) {
                          const name = state.activePayload[0].payload.name as string;
                          handleParetoDrillDown(name);
                        }
                      }}
                    >
                      <XAxis type="number" tickFormatter={(v) => `${v.toFixed(0)}h`} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                      <YAxis 
                        type="category" 
                        dataKey="name" 
                        tick={{ fontSize: 11, fill: "hsl(var(--foreground))" }} 
                        axisLine={false} 
                        tickLine={false}
                        width={95}
                      />
                      <RechartsTooltip 
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-popover border border-border rounded-md p-2 shadow-md text-xs">
                                <div className="font-medium">{data.name}</div>
                                <div className="text-muted-foreground mt-1">
                                  {t('insights.duration', { hours: data.durationHours.toFixed(1), percentage: data.percentage.toFixed(1) })}
                                </div>
                                {paretoDrill.level < 3 && <div className="text-primary mt-1">{t('insights.clickToDrillDeeper')}</div>}
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Bar 
                        dataKey="durationHours" 
                        radius={[0, 4, 4, 0]}
                        maxBarSize={24}
                        cursor={paretoDrill.level < 3 ? "pointer" : "default"}
                      >
                        {classificationData.slice(0, 6).map((entry, index) => (
                          <Cell 
                            key={`cell-${index}`} 
                            fill={entry.color}
                            data-testid={`pareto-classification-${entry.name.replace(/\s+/g, '-')}`}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-muted-foreground text-sm">
                  {t('insights.noClassificationData')}
                </div>
              )
            )}
          </CardContent>
        </Card>

        <Card data-testid="oee-gauge">
          <CardHeader className="py-3 gap-0">
            <CardTitle className="text-base flex items-center gap-2">
              <Gauge className="h-4 w-4" />
              {t('insights.oeeBreakdown')}
            </CardTitle>
            <CardDescription className="text-xs">{t('insights.performanceMetrics')}</CardDescription>
          </CardHeader>
          <CardContent>
            {compareData?.periodB?.kpi ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-center gap-4">
                  <div className="relative w-32 h-32">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: "OEE", value: compareData.periodB.kpi.oee || 0 },
                            { name: "Loss", value: 100 - (compareData.periodB.kpi.oee || 0) }
                          ]}
                          cx="50%"
                          cy="50%"
                          innerRadius={35}
                          outerRadius={50}
                          startAngle={90}
                          endAngle={-270}
                          dataKey="value"
                        >
                          <Cell fill="hsl(142.1 76.2% 36.3%)" />
                          <Cell fill="hsl(var(--muted))" />
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <div className="text-lg font-bold">{(compareData.periodB.kpi.oee || 0).toFixed(1)}%</div>
                      <div className="text-[10px] text-muted-foreground">{t('insights.oee')}</div>
                    </div>
                  </div>
                  <div className="relative w-32 h-32">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: "Availability", value: compareData.periodB.kpi.availability || 0 },
                            { name: "Loss", value: 100 - (compareData.periodB.kpi.availability || 0) }
                          ]}
                          cx="50%"
                          cy="50%"
                          innerRadius={35}
                          outerRadius={50}
                          startAngle={90}
                          endAngle={-270}
                          dataKey="value"
                        >
                          <Cell fill="hsl(217.2 91.2% 59.8%)" />
                          <Cell fill="hsl(var(--muted))" />
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <div className="text-lg font-bold">{(compareData.periodB.kpi.availability || 0).toFixed(1)}%</div>
                      <div className="text-[10px] text-muted-foreground">{t('calendar.availability')}</div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 bg-muted/30 rounded-md">
                    <div className="text-lg font-bold">{compareData.periodB.kpi.actual?.toLocaleString() || 0}</div>
                    <div className="text-xs text-muted-foreground">{t('calendar.actual')}</div>
                  </div>
                  <div className="p-2 bg-muted/30 rounded-md">
                    <div className="text-lg font-bold">{compareData.periodB.kpi.planned?.toLocaleString() || 0}</div>
                    <div className="text-xs text-muted-foreground">{t('calendar.plan')}</div>
                  </div>
                  <div className={cn(
                    "p-2 rounded-md",
                    (compareData.periodB.kpi.delta || 0) < 0 ? "bg-destructive/10" : "bg-green-500/10"
                  )}>
                    <div className={cn(
                      "text-lg font-bold",
                      (compareData.periodB.kpi.delta || 0) < 0 ? "text-destructive" : "text-green-500"
                    )}>
                      {(compareData.periodB.kpi.delta || 0) > 0 ? "+" : ""}{compareData.periodB.kpi.delta || 0}
                    </div>
                    <div className="text-xs text-muted-foreground">{t('calendar.delta')}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-muted-foreground text-sm">
                {t('insights.noOeeData')}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card data-testid="top-actions-panel">
        <CardHeader className="py-3 gap-0">
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            {t('insights.recommendedActions')}
          </CardTitle>
          <CardDescription className="text-xs">{t('insights.prioritizedNextSteps')}</CardDescription>
        </CardHeader>
        <CardContent>
          {topActions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">{t('insights.noActions')}</p>
          ) : (
            <ul className="space-y-3">
              {topActions.map((action, idx) => (
                <li key={action.id} className="flex items-start gap-3">
                  <div className={cn(
                    "flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium",
                    action.priorityKey === "critical" ? "bg-destructive/20 text-destructive" :
                    action.priorityKey === "high" ? "bg-orange-500/20 text-orange-500" :
                    action.priorityKey === "medium" ? "bg-amber-500/20 text-amber-500" :
                    "bg-muted text-muted-foreground"
                  )}>
                    {idx + 1}
                  </div>
                  {action.type === "station" || action.type === "type" ? (
                    <button 
                      className="text-left text-sm hover:underline flex-1"
                      onClick={() => action.type === "station" && action.target ? handleStationClick(action.target) : action.type === "type" && action.target ? handleTypeClick(action.target) : null}
                      data-testid={`action-${action.id}`}
                    >
                      {action.rawText || t(action.textKey, action.textParams)}
                    </button>
                  ) : (
                    <span className="text-sm flex-1" data-testid={`action-${action.id}`}>
                      {action.rawText || t(action.textKey, action.textParams)}
                    </span>
                  )}
                  <Badge variant="outline" className="flex-shrink-0 text-xs">
                    {t(`insights.${action.priorityKey}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card data-testid="hotspots-table">
        <CardHeader className="py-3 gap-0">
          <CardTitle className="text-base flex items-center gap-2">
            <Factory className="h-4 w-4" />
            {t('insights.rootCauseHotspots')}
          </CardTitle>
          <CardDescription className="text-xs">{t('insights.stationsRequiringAttention')}</CardDescription>
        </CardHeader>
        <CardContent>
          {hotspots.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4" data-testid="hotspots-empty">
              {t('insights.noHotspots')}
            </p>
          ) : (
            <div className="overflow-x-auto" data-testid="hotspots-content">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-2 px-2 font-medium text-muted-foreground">{t('filters.station').replace(':', '')}</th>
                    <th className="text-left py-2 px-2 font-medium text-muted-foreground">{t('insights.zone')}</th>
                    <th className="text-left py-2 px-2 font-medium text-muted-foreground">{t('insights.issue')}</th>
                    <th className="text-right py-2 px-2 font-medium text-muted-foreground">{t('stations.minutes')}</th>
                    <th className="text-center py-2 px-2 font-medium text-muted-foreground">{t('insights.priority')}</th>
                    <th className="text-left py-2 px-2 font-medium text-muted-foreground hidden lg:table-cell">{t('insights.action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {hotspots.map((hotspot, idx) => (
                    <tr 
                      key={`${hotspot.station}-${hotspot.issueType}-${idx}`}
                      className="border-b border-border/50 hover-elevate cursor-pointer"
                      onClick={() => handleStationClick(hotspot.station)}
                      data-testid={`hotspot-row-${idx}`}
                    >
                      <td className="py-2 px-2">
                        <button 
                          className="font-medium hover:underline flex items-center gap-1"
                          onClick={(e) => { e.stopPropagation(); handleStationClick(hotspot.station); }}
                        >
                          <Factory className="h-3 w-3" />
                          {hotspot.station}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-muted-foreground">{hotspot.zone}</td>
                      <td className="py-2 px-2">
                        <button 
                          className="hover:underline truncate max-w-[150px] block"
                          onClick={(e) => { e.stopPropagation(); handleTypeClick(hotspot.issueType); }}
                          title={hotspot.issueType}
                        >
                          {hotspot.issueType.length > 18 ? hotspot.issueType.slice(0, 18) + '...' : hotspot.issueType}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        {hotspot.minutes}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <Badge 
                          variant="outline" 
                          className={cn("text-xs", hotspot.priorityColor)}
                        >
                          {t(`insights.${hotspot.priorityKey}`)}
                        </Badge>
                      </td>
                      <td className="py-2 px-2 text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate" title={t(hotspot.actionKey)}>
                        <div className="flex items-center gap-1">
                          <Wrench className="h-3 w-3 flex-shrink-0" />
                          <span className="truncate">{t(hotspot.actionKey)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
