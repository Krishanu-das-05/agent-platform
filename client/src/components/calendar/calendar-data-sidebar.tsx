import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVariance } from "@/lib/variance-context";
import { useLocation } from "wouter";
import { TrendingUp, MapPin, Clock, ChevronRight, ChevronDown, ArrowLeft, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ZONE_MAPPING } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CalendarHeatmap } from "@/components/shared/calendar-heatmap";
import type { StationData, DowntimeEvent, CalendarDay } from "@shared/schema";

interface AvailableDateRanges {
  recommended: { from: string; to: string };
  windowDays: number | null;
}

interface CalendarDataSidebarProps {
  selectedDay?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  isExplicitDateSelection?: boolean;
  isFromCompare?: boolean;
}

interface ContextSummary {
  downtimeByType: Array<{ type: string; durationHours: number; percentage: number; color: string }>;
  hourlyDistribution: Array<{ hour: number; durationMinutes: number; eventCount: number }>;
  summary: {
    dominantDriver: { name: string; share: number };
    mainStation: { id: string; share: number };
    peakWindow: { hour: string; share: number };
    totalDowntimeHours: number;
    eventCount: number;
  };
}

interface ClassificationBreakdown {
  name: string;
  durationHours: number;
  percentage: number;
  eventCount: number;
  color: string;
}

interface DrillDownPath {
  level: 0 | 1 | 2 | 3;
  parentType: string | null;
  path: Array<{ level: number; name: string }>;
  ancestors: {
    downtimeType?: string;
    classification2?: string;
    classification3?: string;
  };
}

export function CalendarDataSidebar({
  selectedDay,
  dateFrom,
  dateTo,
  isExplicitDateSelection = false,
  isFromCompare = false,
}: CalendarDataSidebarProps) {
  const [, navigate] = useLocation();
  const {
    setSelectedType,
    setSelectedStation,
    setSelectedHour,
    setSelectedDay,
    setDayA,
    setDayB,
    setDatePreset,
    setIsExplicitDateSelection,
    clearAllFilters,
    selectedType: contextSelectedType,
    selectedHour: contextSelectedHour,
    selectedStation: contextSelectedStation,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
  } = useVariance();

  const { data: availableRanges } = useQuery<AvailableDateRanges>({
    queryKey: ["/api/date-range"],
  });

  const heatmapMinDate = availableRanges?.windowDays !== null ? availableRanges?.recommended?.from : undefined;

  const buildHeatmapUrl = () => {
    const params = new URLSearchParams();
    if (availableRanges?.recommended) {
      params.set("from", availableRanges.recommended.from);
      params.set("to", availableRanges.recommended.to);
    }
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    const queryString = params.toString();
    return `/api/calendar/heatmap${queryString ? '?' + queryString : ''}`;
  };

  const { data: heatmapData, isLoading: heatmapLoading } = useQuery<CalendarDay[]>({
    queryKey: ["/api/calendar/heatmap", includePlanned, includeAbnehmer, includeZubringer, availableRanges?.recommended?.from, availableRanges?.recommended?.to],
    queryFn: async () => {
      const res = await fetch(buildHeatmapUrl());
      if (!res.ok) throw new Error("Failed to fetch heatmap");
      return res.json();
    },
    enabled: !!availableRanges,
  });

  const handleDayClick = useCallback((day: CalendarDay) => {
    setDayA(day.date);
    setDayB(day.date);
    setSelectedDay(day.date);
    setSelectedStation(null);
    setSelectedType(null);
    setSelectedHour(null);
    setDatePreset("calendar.custom");
    setIsExplicitDateSelection(true);
  }, [setDayA, setDayB, setSelectedDay, setSelectedStation, setSelectedType, setSelectedHour, setDatePreset, setIsExplicitDateSelection]);

  const handleMonthChange = useCallback((monthStart: string, monthEnd: string) => {
    setDayA(monthEnd);
    setDayB(monthStart);
    setDatePreset("calendar.custom");
    setIsExplicitDateSelection(false);
    clearAllFilters();
  }, [setDayA, setDayB, setDatePreset, setIsExplicitDateSelection, clearAllFilters]);

  const activeStation = contextSelectedStation;
  const activeType = contextSelectedType;
  const activeHour = contextSelectedHour;

  const [drillDown, setDrillDown] = useState<DrillDownPath>({
    level: 0,
    parentType: null,
    path: [],
    ancestors: {},
  });

  const previousActiveTypeRef = useRef<string | null | undefined>(activeType);

  const handleDrillDownReset = () => {
    setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
    setSelectedType(null);
    previousActiveTypeRef.current = null;
  };

  useEffect(() => {
    if (previousActiveTypeRef.current !== activeType) {
      setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
      previousActiveTypeRef.current = activeType;
    }
  }, [activeType]);

  const buildQueryParams = () => {
    const params = new URLSearchParams();
    if (selectedDay) {
      params.set("from", selectedDay);
      params.set("to", selectedDay);
    } else {
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
    }
    if (activeStation) params.set("stationId", activeStation);
    if (activeType) params.set("type", activeType);
    if (activeHour !== null && activeHour !== undefined) params.set("hour", activeHour.toString());
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };

  const queryParams = buildQueryParams();

  const { data: contextData, isLoading } = useQuery<ContextSummary>({
    queryKey: [`/api/context-summary?${queryParams}`],
    enabled: !!(dateFrom && dateTo) || !!selectedDay,
  });

  const buildClassificationQueryParams = () => {
    const params = new URLSearchParams();
    if (selectedDay) {
      params.set("from", selectedDay);
      params.set("to", selectedDay);
    } else {
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
    }
    if (activeStation) params.set("stationId", activeStation);
    if (activeHour !== null && activeHour !== undefined) params.set("hour", activeHour.toString());
    if (drillDown.parentType) params.set("parentType", drillDown.parentType);
    if (drillDown.level > 0) params.set("level", drillDown.level.toString());
    if (drillDown.ancestors.downtimeType) params.set("downtimeType", drillDown.ancestors.downtimeType);
    if (drillDown.ancestors.classification2) params.set("classification2", drillDown.ancestors.classification2);
    if (drillDown.ancestors.classification3) params.set("classification3", drillDown.ancestors.classification3);
    if (includePlanned) params.set("includePlanned", "true");
    return params.toString();
  };

  const classificationQueryParams = buildClassificationQueryParams();

  const { data: classificationData, isLoading: isLoadingClassification } = useQuery<ClassificationBreakdown[]>({
    queryKey: [`/api/classification-breakdown?${classificationQueryParams}`],
    enabled: drillDown.level > 0 && drillDown.parentType !== null && !!(dateFrom && dateTo || selectedDay),
  });

  const handleDrillDown = (typeName: string) => {
    if (drillDown.level === 0) {
      setDrillDown({
        level: 1,
        parentType: typeName,
        path: [{ level: 1, name: typeName }],
        ancestors: { downtimeType: typeName },
      });
    } else if (drillDown.level === 1 && classificationData && classificationData.length > 0) {
      setDrillDown({
        level: 2,
        parentType: typeName,
        path: [...drillDown.path, { level: 2, name: typeName }],
        ancestors: { ...drillDown.ancestors, classification2: typeName },
      });
    } else if (drillDown.level === 2 && classificationData && classificationData.length > 0) {
      setDrillDown({
        level: 3,
        parentType: typeName,
        path: [...drillDown.path, { level: 3, name: typeName }],
        ancestors: { ...drillDown.ancestors, classification3: typeName },
      });
    }
  };

  const handleDrillUp = () => {
    if (drillDown.level === 1) {
      setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
    } else if (drillDown.level === 2) {
      const newPath = drillDown.path.slice(0, 1);
      const newParentType = newPath[0]?.name || null;
      setDrillDown({
        level: 1,
        parentType: newParentType,
        path: newPath,
        ancestors: { downtimeType: newParentType || undefined },
      });
    } else if (drillDown.level === 3) {
      const newPath = drillDown.path.slice(0, 2);
      const newParentType = newPath[1]?.name || null;
      const downtimeType = newPath[0]?.name;
      setDrillDown({
        level: 2,
        parentType: newParentType,
        path: newPath,
        ancestors: {
          downtimeType: downtimeType,
          classification2: newParentType || undefined,
        },
      });
    }
  };

  const hourlyDistribution = useMemo(() => {
    if (!contextData?.hourlyDistribution || contextData.hourlyDistribution.length === 0) {
      return Array.from({ length: 24 }, (_, i) => ({ hour: i, durationMinutes: 0, eventCount: 0, intensity: 0, percentage: 0 }));
    }
    const maxDuration = Math.max(...contextData.hourlyDistribution.map(h => h.durationMinutes), 1);
    const totalDuration = contextData.hourlyDistribution.reduce((sum, h) => sum + h.durationMinutes, 0);
    return contextData.hourlyDistribution.map(h => ({
      ...h,
      intensity: h.durationMinutes / maxDuration,
      percentage: totalDuration > 0 ? (h.durationMinutes / totalDuration) * 100 : 0,
    }));
  }, [contextData?.hourlyDistribution]);

  const formatDurationHours = (hours: number) => {
    if (hours < 1) return `${Math.round(hours * 60)}m`;
    return hours % 1 === 0 ? `${hours}h` : `${hours.toFixed(1)}h`;
  };

  const getHourColor = (intensity: number) => {
    if (intensity === 0) return "bg-muted";
    if (intensity < 0.25) return "bg-green-500/40";
    if (intensity < 0.5) return "bg-amber-500/50";
    if (intensity < 0.75) return "bg-orange-500/60";
    return "bg-red-500/70";
  };

  const handleTypeClick = (type: string) => {
    setSelectedType(activeType === type ? null : type);
  };

  const handleHourClick = (hour: number) => {
    setSelectedHour(activeHour === hour ? null : hour);
  };

  const handleStationClick = (stationId: string) => {
    setSelectedStation(stationId);
    navigate(`/stations?highlight=${stationId}`);
  };

  const handleDominantDriverClick = () => {
    if (contextData?.summary?.dominantDriver?.name) {
      handleTypeClick(contextData.summary.dominantDriver.name);
    }
  };

  const handleMainStationClick = () => {
    if (contextData?.summary?.mainStation?.id) {
      handleStationClick(contextData.summary.mainStation.id);
    }
  };

  const handlePeakWindowClick = () => {
    if (contextData?.summary?.peakWindow?.hour) {
      const hourMatch = contextData.summary.peakWindow.hour.match(/^(\d+)/);
      if (hourMatch) {
        handleHourClick(parseInt(hourMatch[1], 10));
      }
    }
  };

  const isInitialHeatmapLoad = heatmapLoading && !heatmapData;

  return (
    <div className="w-full h-full bg-card overflow-y-auto scrollbar-hidden" data-testid="calendar-data-sidebar">
      <div className="p-4 space-y-5">
        {heatmapData && heatmapData.length > 0 && (
          <div data-testid="sidebar-heatmap-section">
            <CalendarHeatmap
              data={heatmapData}
              onDayClick={handleDayClick}
              onMonthChange={handleMonthChange}
              minDate={heatmapMinDate}
            />
          </div>
        )}

        {isInitialHeatmapLoad && (
          <div className="space-y-2">
            <div className="h-48 bg-muted animate-pulse rounded" />
          </div>
        )}

        <div data-testid="downtime-by-type-section">
          <div className="flex items-center gap-2 mb-3">
            {drillDown.level > 0 && (
              <button
                onClick={handleDrillUp}
                className="p-1 rounded hover-elevate"
                data-testid="button-drill-up"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <h3 className="text-sm font-medium">
              {drillDown.level > 0 ? (
                <span className="flex items-center gap-1 flex-wrap">
                  <button
                    onClick={handleDrillDownReset}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                    data-testid="breadcrumb-root"
                  >
                    Types
                  </button>
                  {drillDown.path.map((item, index) => (
                    <span key={index} className="flex items-center gap-1">
                      <ChevronRight className="h-3 w-3 text-muted-foreground" />
                      <span className={index === drillDown.path.length - 1 ? "text-foreground" : "text-muted-foreground"}>
                        {item.name}
                      </span>
                    </span>
                  ))}
                </span>
              ) : (
                activeStation ? `Station ${activeStation} Downtime` : "Downtime by Type"
              )}
            </h3>
          </div>

          {drillDown.level > 0 && (
            <div className="text-[10px] text-muted-foreground mb-2">
              Level {drillDown.level + 1} Classification
            </div>
          )}

          {drillDown.level > 0 ? (
            isLoadingClassification ? (
              <div className="space-y-2">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded" />
                ))}
              </div>
            ) : classificationData && classificationData.length > 0 ? (
              <div className="space-y-2">
                {classificationData.map((item) => (
                  <Tooltip key={item.name}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => drillDown.level < 3 ? handleDrillDown(item.name) : undefined}
                        className={cn(
                          "w-full text-left hover-elevate rounded p-2 transition-all group",
                          drillDown.level < 3 ? "cursor-pointer" : "cursor-default"
                        )}
                        data-testid={`classification-bar-${item.name}`}
                      >
                        <div className="flex justify-between text-xs mb-1 gap-2">
                          <span className="truncate flex-1 flex items-center gap-1">
                            {item.name}
                            {drillDown.level < 3 && (
                              <ChevronDown className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                            )}
                          </span>
                          <span className="text-muted-foreground flex-shrink-0">
                            {formatDurationHours(item.durationHours)} ({item.percentage.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(item.percentage, 100)}%`,
                              backgroundColor: item.color || "hsl(var(--primary))",
                            }}
                          />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="text-xs">
                      <div className="space-y-1">
                        <div className="font-medium">{item.name}</div>
                        <div className="text-muted-foreground">
                          <div>Duration: {formatDurationHours(item.durationHours)}</div>
                          <div>Share: {item.percentage.toFixed(1)}%</div>
                          <div>Events: {item.eventCount}</div>
                          {drillDown.level < 3 && <div className="text-primary">Click to drill down</div>}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No classification data at this level</p>
            )
          ) : (
            isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded" />
                ))}
              </div>
            ) : contextData?.downtimeByType && contextData.downtimeByType.length > 0 ? (
              <div className="space-y-2">
                {contextData.downtimeByType.map((item) => (
                  <Tooltip key={item.type}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => handleDrillDown(item.type)}
                        className={cn(
                          "w-full text-left hover-elevate rounded p-2 transition-all group",
                          activeType === item.type ? "ring-1 ring-primary bg-primary/5" : ""
                        )}
                        data-testid={`type-bar-${item.type}`}
                      >
                        <div className="flex justify-between text-xs mb-1 gap-2">
                          <span className="truncate flex-1 flex items-center gap-1">
                            {item.type}
                            <ChevronDown className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                          </span>
                          <span className="text-muted-foreground flex-shrink-0">
                            {formatDurationHours(item.durationHours)} ({item.percentage.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(item.percentage, 100)}%`,
                              backgroundColor: item.color || "hsl(var(--primary))",
                            }}
                          />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="text-xs">
                      <div className="space-y-1">
                        <div className="font-medium">{item.type}</div>
                        <div className="text-muted-foreground">
                          <div>Duration: {formatDurationHours(item.durationHours)}</div>
                          <div>Share: {item.percentage.toFixed(1)}% of total</div>
                          <div className="text-primary">Click to drill down</div>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No downtime data available</p>
            )
          )}
        </div>

        <div data-testid="hourly-distribution-section">
          <h3 className="text-sm font-medium mb-3">Hourly Distribution</h3>
          <div className="grid grid-cols-12 gap-1">
            {hourlyDistribution.map((hourData) => (
              <Tooltip key={hourData.hour}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => handleHourClick(hourData.hour)}
                    className={cn(
                      "aspect-square rounded text-[10px] flex items-center justify-center transition-all hover-elevate",
                      getHourColor(hourData.intensity),
                      activeHour === hourData.hour ? "ring-2 ring-primary" : ""
                    )}
                    data-testid={`hour-${hourData.hour}`}
                  >
                    {hourData.hour}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                  <div className="space-y-1">
                    <div className="font-medium">{hourData.hour.toString().padStart(2, "0")}:00 - {(hourData.hour + 1).toString().padStart(2, "0")}:00</div>
                    <div className="text-muted-foreground">
                      <div>Duration: {Math.round(hourData.durationMinutes)} min</div>
                      <div>Events: {hourData.eventCount}</div>
                      <div>Daily activity: {hourData.percentage.toFixed(1)}%</div>
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="flex justify-between mt-1.5 text-[10px] text-muted-foreground">
            <span>12 AM</span>
            <span>6 AM</span>
            <span>12 PM</span>
            <span>6 PM</span>
            <span>12 AM</span>
          </div>
        </div>

        <div data-testid="summary-cards-section">
          <h3 className="text-sm font-medium mb-3">Key Insights</h3>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-14 bg-muted animate-pulse rounded" />
              ))}
            </div>
          ) : contextData?.summary ? (
            <div className="space-y-2">
              <button
                onClick={handleDominantDriverClick}
                className={cn(
                  "w-full flex items-center gap-3 p-3 rounded-md hover-elevate transition-all",
                  "bg-muted/50",
                  activeType === contextData.summary.dominantDriver?.name ? "ring-1 ring-primary bg-primary/5" : ""
                )}
                data-testid="summary-card-dominant-driver"
              >
                <div className="flex-shrink-0 w-8 h-8 rounded-md bg-orange-500/20 flex items-center justify-center">
                  <TrendingUp className="h-4 w-4 text-orange-500" />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Dominant Driver</div>
                  <div className="text-sm font-medium truncate">{contextData.summary.dominantDriver?.name || "N/A"}</div>
                </div>
                <div className="text-sm font-semibold text-muted-foreground">
                  {contextData.summary.dominantDriver?.share?.toFixed(0) || 0}%
                </div>
              </button>

              <button
                onClick={handleMainStationClick}
                className={cn(
                  "w-full flex items-center gap-3 p-3 rounded-md hover-elevate transition-all",
                  "bg-muted/50",
                  activeStation === contextData.summary.mainStation?.id ? "ring-1 ring-primary bg-primary/5" : ""
                )}
                data-testid="summary-card-main-station"
              >
                <div className="flex-shrink-0 w-8 h-8 rounded-md bg-blue-500/20 flex items-center justify-center">
                  <MapPin className="h-4 w-4 text-blue-500" />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Main Station</div>
                  <div className="text-sm font-medium truncate">
                    {contextData.summary.mainStation?.id &&
                     contextData.summary.mainStation.id !== "Unknown" &&
                     /^\d{3}$/.test(contextData.summary.mainStation.id)
                      ? `Station ${contextData.summary.mainStation.id}`
                      : "No station identified"}
                  </div>
                </div>
                <div className="text-sm font-semibold text-muted-foreground">
                  {contextData.summary.mainStation?.share?.toFixed(0) || 0}%
                </div>
              </button>

              <button
                onClick={handlePeakWindowClick}
                className={cn(
                  "w-full flex items-center gap-3 p-3 rounded-md hover-elevate transition-all",
                  "bg-muted/50"
                )}
                data-testid="summary-card-peak-window"
              >
                <div className="flex-shrink-0 w-8 h-8 rounded-md bg-purple-500/20 flex items-center justify-center">
                  <Clock className="h-4 w-4 text-purple-500" />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Peak Window</div>
                  <div className="text-sm font-medium truncate">{contextData.summary.peakWindow?.hour || "N/A"}</div>
                </div>
                <div className="text-sm font-semibold text-muted-foreground">
                  {contextData.summary.peakWindow?.share?.toFixed(0) || 0}%
                </div>
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No summary data available</p>
          )}
        </div>

        {contextData?.summary && (
          <div className="p-3 bg-muted/30 rounded-md border border-border" data-testid="narrative-insights">
            <h3 className="text-sm font-medium mb-2">Actionable Insights</h3>
            <div className="space-y-2 text-xs text-muted-foreground">
              {contextData.summary.dominantDriver?.name && contextData.summary.dominantDriver?.share > 0 && (
                <p data-testid="insight-dominant-driver">
                  <span className="text-foreground font-medium">{contextData.summary.dominantDriver.name}</span> accounts for{" "}
                  <span className="text-foreground font-medium">{Math.round(contextData.summary.dominantDriver.share)}%</span> of total downtime.
                  {contextData.summary.dominantDriver.share >= 50 && " Consider prioritizing this loss category."}
                </p>
              )}
              {contextData.summary.mainStation?.id &&
               contextData.summary.mainStation.id !== "Unknown" &&
               /^\d{3}$/.test(contextData.summary.mainStation.id) && (
                <p data-testid="insight-main-station">
                  Station <span className="text-foreground font-medium">{contextData.summary.mainStation.id}</span>{" "}
                  ({ZONE_MAPPING[contextData.summary.mainStation.id] || "Unknown Zone"}) contributes{" "}
                  <span className="text-foreground font-medium">{Math.round(contextData.summary.mainStation.share)}%</span> of losses.
                </p>
              )}
              {contextData.summary.peakWindow?.hour && (
                <p data-testid="insight-peak-window">
                  Peak downtime occurs at <span className="text-foreground font-medium">{contextData.summary.peakWindow.hour}</span>{" "}
                  representing <span className="text-foreground font-medium">{Math.round(contextData.summary.peakWindow.share)}%</span> of daily activity.
                </p>
              )}
              {contextData.summary.totalDowntimeHours > 0 && (
                <p data-testid="insight-total-downtime">
                  Total downtime: <span className="text-foreground font-medium">{formatDurationHours(contextData.summary.totalDowntimeHours)}</span>{" "}
                  across <span className="text-foreground font-medium">{contextData.summary.eventCount}</span> events.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
