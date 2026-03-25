import { useMemo, useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useVariance } from "@/lib/variance-context";
import { useLocation } from "wouter";
import { X, TrendingUp, MapPin, Clock, ChevronRight, ChevronDown, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { ZONE_MAPPING } from "@/lib/domain";
import { getCurrentLocale } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { StationData, DowntimeEvent } from "@shared/schema";

type PanelMode = "calendar" | "stations";

interface ContextPanelProps {
  selectedDay?: string | null;
  selectedStation?: string | null;
  selectedType?: string | null;
  selectedHour?: number | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  mode?: PanelMode;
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
  // Store full ancestor chain for API queries
  ancestors: {
    downtimeType?: string;
    classification2?: string;
    classification3?: string;
  };
}

export function ContextPanel({ 
  selectedDay, 
  selectedStation, 
  selectedType,
  selectedHour,
  dateFrom,
  dateTo,
  mode = "calendar",
  isExplicitDateSelection = false,
  isFromCompare = false,
}: ContextPanelProps) {
  const { t } = useTranslation();
  const [, navigate] = useLocation();
  const { 
    setSelectedType, 
    setSelectedStation, 
    setSelectedHour,
    selectedType: contextSelectedType,
    selectedHour: contextSelectedHour,
    selectedStation: contextSelectedStation,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
  } = useVariance();

  const activeStation = selectedStation || contextSelectedStation;
  const activeType = selectedType || contextSelectedType;
  const activeHour = selectedHour !== null && selectedHour !== undefined ? selectedHour : contextSelectedHour;

  // Hierarchical drill-down state
  const [drillDown, setDrillDown] = useState<DrillDownPath>({
    level: 0,
    parentType: null,
    path: [],
    ancestors: {},
  });

  // Track previous activeType to detect external changes
  const previousActiveTypeRef = useRef<string | null | undefined>(activeType);

  // Reset drill-down when type changes - also clears selectedType to prevent stale state
  const handleDrillDownReset = () => {
    setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
    // Clear selected type in context to ensure fresh drill-down state
    setSelectedType(null);
    previousActiveTypeRef.current = null;
  };

  // Reset drill-down state when activeType changes externally (not via drill-down)
  useEffect(() => {
    if (previousActiveTypeRef.current !== activeType) {
      // Type changed externally, reset drill-down state
      setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
      previousActiveTypeRef.current = activeType;
    }
  }, [activeType]);

  const buildQueryParams = () => {
    const params = new URLSearchParams();
    // Use selectedDay as date range if provided, otherwise use dateFrom/dateTo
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

  // Build query params for type-specific queries
  const buildTypeQueryParams = () => {
    const params = new URLSearchParams();
    if (selectedDay) {
      params.set("from", selectedDay);
      params.set("to", selectedDay);
    } else {
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
    }
    if (activeType) params.set("types", activeType);
    if (includePlanned) params.set("includePlanned", "true");
    return params.toString();
  };

  const typeQueryParams = buildTypeQueryParams();

  // Fetch top stations for the selected type (using typeQueryParams to filter by type and date)
  const { data: typeStationsData, isLoading: isLoadingTypeStations } = useQuery<StationData[]>({
    queryKey: [`/api/stations/all?${typeQueryParams}`],
    enabled: !!activeType && !!typeQueryParams && !!(dateFrom && dateTo || selectedDay),
  });

  // Fetch recent events for the selected type (using typeQueryParams with limit)
  const { data: typeEventsData, isLoading: isLoadingTypeEvents } = useQuery<DowntimeEvent[]>({
    queryKey: [`/api/downtime-events?${typeQueryParams}&limit=5`],
    enabled: !!activeType && !!typeQueryParams && !!(dateFrom && dateTo || selectedDay),
  });

  // Build query params for classification breakdown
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
    // Include full ancestor chain for proper filtering at each level
    if (drillDown.ancestors.downtimeType) params.set("downtimeType", drillDown.ancestors.downtimeType);
    if (drillDown.ancestors.classification2) params.set("classification2", drillDown.ancestors.classification2);
    if (drillDown.ancestors.classification3) params.set("classification3", drillDown.ancestors.classification3);
    if (includePlanned) params.set("includePlanned", "true");
    return params.toString();
  };

  const classificationQueryParams = buildClassificationQueryParams();

  // Fetch classification breakdown for drill-down
  const { data: classificationData, isLoading: isLoadingClassification } = useQuery<ClassificationBreakdown[]>({
    queryKey: [`/api/classification-breakdown?${classificationQueryParams}`],
    enabled: drillDown.level > 0 && drillDown.parentType !== null && !!(dateFrom && dateTo || selectedDay),
  });

  // Handle drill-down navigation
  const handleDrillDown = (typeName: string) => {
    if (drillDown.level === 0) {
      // Drilling from level 0 (downtimeType) to level 1 (classification2)
      setDrillDown({
        level: 1,
        parentType: typeName,
        path: [{ level: 1, name: typeName }],
        ancestors: { downtimeType: typeName },
      });
    } else if (drillDown.level === 1 && classificationData && classificationData.length > 0) {
      // Drilling from level 1 (classification2) to level 2 (classification3)
      setDrillDown({
        level: 2,
        parentType: typeName,
        path: [...drillDown.path, { level: 2, name: typeName }],
        ancestors: { ...drillDown.ancestors, classification2: typeName },
      });
    } else if (drillDown.level === 2 && classificationData && classificationData.length > 0) {
      // Drilling from level 2 (classification3) to level 3 (classification4)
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
      // Going from level 1 back to root - fully reset
      setDrillDown({ level: 0, parentType: null, path: [], ancestors: {} });
    } else if (drillDown.level === 2) {
      // Going from level 2 back to level 1
      // Derive parentType from path (first item is the downtimeType)
      const newPath = drillDown.path.slice(0, 1);
      const newParentType = newPath[0]?.name || null;
      setDrillDown({
        level: 1,
        parentType: newParentType,
        path: newPath,
        ancestors: { downtimeType: newParentType || undefined },
      });
    } else if (drillDown.level === 3) {
      // Going from level 3 back to level 2
      // Derive parentType from path (second item is classification2)
      const newPath = drillDown.path.slice(0, 2);
      const newParentType = newPath[1]?.name || null;
      const downtimeType = newPath[0]?.name;
      setDrillDown({
        level: 2,
        parentType: newParentType,
        path: newPath,
        ancestors: { 
          downtimeType: downtimeType, 
          classification2: newParentType || undefined 
        },
      });
    }
  };

  // Get top 5 stations by downtime for the selected type
  const topStationsForType = useMemo(() => {
    if (!typeStationsData || !activeType) return [];
    
    return typeStationsData
      .filter(station => {
        // Only include stations that have downtime for the selected type
        return station.downtimeTypes && station.downtimeTypes[activeType];
      })
      .map(station => ({
        ...station,
        typeDowntimeMinutes: station.downtimeTypes?.[activeType] || 0,
      }))
      .sort((a, b) => (b.typeDowntimeMinutes || 0) - (a.typeDowntimeMinutes || 0))
      .slice(0, 5);
  }, [typeStationsData, activeType]);

  // Get top 5 recent events for the selected type
  const recentEventsForType = useMemo(() => {
    if (!typeEventsData) return [];
    
    // Filter by selected type and sort by start time (most recent first)
    return typeEventsData
      .filter(event => event.downtimeType === activeType)
      .sort((a, b) => new Date(b.downtimeStartDatetime).getTime() - new Date(a.downtimeStartDatetime).getTime())
      .slice(0, 5);
  }, [typeEventsData, activeType]);

  const hourlyDistribution = useMemo(() => {
    if (!contextData?.hourlyDistribution || contextData.hourlyDistribution.length === 0) {
      return Array.from({ length: 24 }, (_, i) => ({ hour: i, durationMinutes: 0, eventCount: 0, intensity: 0, percentage: 0 }));
    }
    
    const maxDuration = Math.max(...contextData.hourlyDistribution.map(h => h.durationMinutes), 1);
    const totalDuration = contextData.hourlyDistribution.reduce((sum, h) => sum + h.durationMinutes, 0);
    
    return contextData.hourlyDistribution.map(h => ({
      ...h,
      intensity: h.durationMinutes / maxDuration,
      percentage: totalDuration > 0 ? (h.durationMinutes / totalDuration) * 100 : 0
    }));
  }, [contextData?.hourlyDistribution]);

  const formatDurationHours = (hours: number) => {
    if (hours < 1) {
      return `${Math.round(hours * 60)}m`;
    }
    return hours % 1 === 0 ? `${hours}h` : `${hours.toFixed(1)}h`;
  };

  const formatDurationMinutes = (minutes: number) => {
    if (minutes < 60) {
      return `${Math.round(minutes)}m`;
    }
    const hours = minutes / 60;
    if (hours % 1 === 0) {
      return `${Math.round(hours)}h`;
    }
    return `${hours.toFixed(1)}h`;
  };

  const formatDateTime = (dateTimeString: string) => {
    try {
      const locale = getCurrentLocale();
      const date = new Date(dateTimeString);
      const timeStr = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
      const dateStr = date.toLocaleDateString(locale, { month: "short", day: "numeric" });
      return { time: timeStr, date: dateStr };
    } catch {
      return { time: "N/A", date: "N/A" };
    }
  };

  const handleClearType = () => {
    setSelectedType(null);
  };

  const getHourColor = (intensity: number) => {
    if (intensity === 0) return "bg-muted";
    if (intensity < 0.25) return "bg-green-500/40";
    if (intensity < 0.5) return "bg-amber-500/50";
    if (intensity < 0.75) return "bg-orange-500/60";
    return "bg-red-500/70";
  };

  const handleTypeClick = (type: string) => {
    if (activeType === type) {
      setSelectedType(null);
    } else {
      setSelectedType(type);
    }
  };

  const handleHourClick = (hour: number) => {
    if (activeHour === hour) {
      setSelectedHour(null);
    } else {
      setSelectedHour(hour);
    }
  };

  const handleStationClick = (stationId: string) => {
    setSelectedStation(stationId);
    navigate(`/stations?highlight=${stationId}`);
  };

  const handleClearStation = () => {
    setSelectedStation(null);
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

  return (
    <div className="w-full h-full bg-card p-4 overflow-y-auto scrollbar-hidden" data-testid="context-panel">
      {activeStation && (
        <div className="mb-4 pb-3 border-b border-border" data-testid="active-station-header">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{t('contextPanel.mainStation', { id: activeStation })}</div>
              <div className="text-xs text-muted-foreground">{ZONE_MAPPING[activeStation] || t('contextPanel.unknownZone')}</div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleClearStation}
              className="h-7 w-7"
              data-testid="button-clear-station"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      
      {/* Date display - shows when user has made explicit selection or is coming from Compare */}
      {!activeStation && (() => {
        if (selectedDay) {
          // Single day selected - format nicely
          const date = new Date(selectedDay);
          const locale = getCurrentLocale();
          const formatted = date.toLocaleDateString(locale, { 
            month: "long", 
            day: "numeric", 
            year: "numeric" 
          });
          return (
            <div className="text-sm text-muted-foreground mb-4 pb-3 border-b border-border" data-testid="date-display">
              {t('contextPanel.showingDataFor')} <span className="text-foreground font-medium">{formatted}</span>
            </div>
          );
        } else if ((isExplicitDateSelection || isFromCompare) && dateFrom && dateTo) {
          // Date range - format as range
          const locale = getCurrentLocale();
          const from = new Date(dateFrom);
          const to = new Date(dateTo);
          const isSameDay = dateFrom === dateTo;
          
          if (isSameDay) {
            const formatted = from.toLocaleDateString(locale, { 
              month: "long", 
              day: "numeric", 
              year: "numeric" 
            });
            return (
              <div className="text-sm text-muted-foreground mb-4 pb-3 border-b border-border" data-testid="date-display">
                {t('contextPanel.showingDataFor')} <span className="text-foreground font-medium">{formatted}</span>
              </div>
            );
          } else {
            const fromFormatted = from.toLocaleDateString(locale, { 
              month: "short", 
              day: "numeric" 
            });
            const toFormatted = to.toLocaleDateString(locale, { 
              month: "short", 
              day: "numeric",
              year: "numeric"
            });
            const daysDiff = Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)) + 1;
            return (
              <div className="text-sm text-muted-foreground mb-4 pb-3 border-b border-border" data-testid="date-display">
                {t('contextPanel.showingDataFor')} <span className="text-foreground font-medium">{fromFormatted} - {toFormatted}</span>
                <span className="text-muted-foreground ml-1">({t('contextPanel.days', { count: daysDiff })})</span>
              </div>
            );
          }
        }
        return null;
      })()}

      {/* Downtime by Type - only show in calendar mode */}
      {mode === "calendar" && (
        <div className="mb-6" data-testid="downtime-by-type-section">
          {/* Header with breadcrumb for drill-down */}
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
                    {t('contextPanel.types')}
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
                activeStation ? t('contextPanel.stationDowntime', { id: activeStation }) : t('contextPanel.downtimeByType')
              )}
            </h3>
          </div>

          {/* Drill-down level indicator */}
          {drillDown.level > 0 && (
            <div className="text-[10px] text-muted-foreground mb-2">
              {t('contextPanel.level', { level: drillDown.level + 1 })}
            </div>
          )}

          {/* Show drill-down content or top-level types */}
          {drillDown.level > 0 ? (
            // Show classification breakdown for current drill-down level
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
                              backgroundColor: item.color || 'hsl(var(--primary))'
                            }}
                          />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="text-xs">
                      <div className="space-y-1">
                        <div className="font-medium">{item.name}</div>
                        <div className="text-muted-foreground">
                          <div>{t('contextPanel.duration')}: {formatDurationHours(item.durationHours)}</div>
                          <div>{t('contextPanel.share')}: {item.percentage.toFixed(1)}%</div>
                          <div>{t('contextPanel.events')}: {item.eventCount}</div>
                          {drillDown.level < 3 && <div className="text-primary">{t('contextPanel.clickToDrillDown')}</div>}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('contextPanel.noClassificationData')}</p>
            )
          ) : (
            // Show top-level downtime types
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
                              backgroundColor: item.color || 'hsl(var(--primary))'
                            }}
                          />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="text-xs">
                      <div className="space-y-1">
                        <div className="font-medium">{item.type}</div>
                        <div className="text-muted-foreground">
                          <div>{t('contextPanel.duration')}: {formatDurationHours(item.durationHours)}</div>
                          <div>{t('contextPanel.share')}: {item.percentage.toFixed(1)}%</div>
                          <div className="text-primary">{t('contextPanel.clickToDrillDown')}</div>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('contextPanel.noDowntimeData')}</p>
            )
          )}
        </div>
      )}

      <div className="mb-6" data-testid="hourly-distribution-section">
        <h3 className="text-sm font-medium mb-3">{t('contextPanel.hourlyDistribution')}</h3>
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
                  <div className="font-medium">{hourData.hour.toString().padStart(2, '0')}:00 - {(hourData.hour + 1).toString().padStart(2, '0')}:00</div>
                  <div className="text-muted-foreground">
                    <div>{t('contextPanel.duration')}: {Math.round(hourData.durationMinutes)} {t('units.min')}</div>
                    <div>{t('contextPanel.events')}: {hourData.eventCount}</div>
                    <div>{t('contextPanel.dailyActivity', { percentage: hourData.percentage.toFixed(1) })}</div>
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
        <h3 className="text-sm font-medium mb-3">{t('contextPanel.keyInsights')}</h3>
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
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('contextPanel.dominantDriverLabel')}</div>
                <div className="text-sm font-medium truncate">{contextData.summary.dominantDriver?.name || 'N/A'}</div>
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
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('contextPanel.mainStationLabel')}</div>
                <div className="text-sm font-medium truncate">
                  {contextData.summary.mainStation?.id && 
                   contextData.summary.mainStation.id !== "Unknown" && 
                   /^\d{3}$/.test(contextData.summary.mainStation.id)
                    ? t('contextPanel.mainStation', { id: contextData.summary.mainStation.id })
                    : t('contextPanel.noStationIdentified')}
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
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('contextPanel.peakWindowLabel')}</div>
                <div className="text-sm font-medium truncate">{contextData.summary.peakWindow?.hour || 'N/A'}</div>
              </div>
              <div className="text-sm font-semibold text-muted-foreground">
                {contextData.summary.peakWindow?.share?.toFixed(0) || 0}%
              </div>
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t('contextPanel.noSummaryData')}</p>
        )}
      </div>

      {/* Actionable Insights - only show in calendar mode */}
      {mode === "calendar" && contextData?.summary && (
        <div className="mb-6 p-3 bg-muted/30 rounded-md border border-border" data-testid="narrative-insights">
          <h3 className="text-sm font-medium mb-2 flex items-center gap-2">
            {t('contextPanel.actionableInsights')}
          </h3>
          <div className="space-y-2 text-xs text-muted-foreground">
            {contextData.summary.dominantDriver?.name && contextData.summary.dominantDriver?.share > 0 && (
              <p data-testid="insight-dominant-driver">
                <span className="text-foreground font-medium">{contextData.summary.dominantDriver.name}</span>{' '}
                {t('contextPanel.accountsForDowntime', { share: Math.round(contextData.summary.dominantDriver.share) })}
                {contextData.summary.dominantDriver.share >= 50 && t('contextPanel.considerPrioritizing')}
              </p>
            )}
            {contextData.summary.mainStation?.id && 
             contextData.summary.mainStation.id !== "Unknown" && 
             /^\d{3}$/.test(contextData.summary.mainStation.id) && (
              <p data-testid="insight-main-station">
                {t('contextPanel.mainStation', { id: contextData.summary.mainStation.id })}{' '}
                ({ZONE_MAPPING[contextData.summary.mainStation.id] || t('contextPanel.unknownZone')}){' '}
                {t('contextPanel.contributesLosses', { share: Math.round(contextData.summary.mainStation.share) })}
              </p>
            )}
            {contextData.summary.peakWindow?.hour && (
              <p data-testid="insight-peak-window">
                {t('contextPanel.peakDowntimeAt', { hour: contextData.summary.peakWindow.hour, share: Math.round(contextData.summary.peakWindow.share) })}
              </p>
            )}
            {contextData.summary.totalDowntimeHours > 0 && (
              <p data-testid="insight-total-downtime">
                {t('contextPanel.totalDowntime', { duration: formatDurationHours(contextData.summary.totalDowntimeHours), count: contextData.summary.eventCount })}
              </p>
            )}
          </div>
        </div>
      )}

      {activeType && (
        <div className="mt-6 pt-4 border-t border-border" data-testid="selected-type-drill-down">
          {/* Type Header */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-medium">{activeType}</h3>
              <p className="text-xs text-muted-foreground">{t('contextPanel.typeDetails')}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearType}
              className="h-7 px-2 text-xs"
              data-testid="button-clear-type"
            >
              {t('contextPanel.clear')}
            </Button>
          </div>

          {/* Top Stations Section */}
          <div className="mb-4" data-testid="type-drill-down-top-stations">
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
              <MapPin className="inline h-3 w-3 mr-1" />
              {t('contextPanel.topStations')}
            </h4>
            {isLoadingTypeStations ? (
              <div className="space-y-1.5">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-10 bg-muted animate-pulse rounded" />
                ))}
              </div>
            ) : topStationsForType.length > 0 ? (
              <div className="space-y-1.5">
                {topStationsForType.map((station, index) => (
                  <Tooltip key={station.id}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => handleStationClick(station.id)}
                        className={cn(
                          "w-full text-left p-2 rounded hover-elevate transition-all flex items-center justify-between gap-2",
                          "bg-muted/40"
                        )}
                        data-testid={`type-station-${station.id}`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium truncate">{t('contextPanel.mainStation', { id: station.id })}</div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {ZONE_MAPPING[station.id] || t('contextPanel.unknownZone')}
                          </div>
                        </div>
                        <div className="flex-shrink-0 flex items-center gap-1">
                          <span className="text-xs font-medium text-foreground">
                            {formatDurationMinutes(station.typeDowntimeMinutes || 0)}
                          </span>
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="text-xs">
                      <div className="space-y-1">
                        <div className="font-medium">{t('contextPanel.mainStation', { id: station.id })}</div>
                        <div className="text-muted-foreground">
                          <div>{t('contextPanel.zone')}: {ZONE_MAPPING[station.id] || t('contextPanel.unknownZone')}</div>
                          <div>{t('contextPanel.downtime')}: {formatDurationMinutes(station.typeDowntimeMinutes || 0)}</div>
                          <div>{t('contextPanel.events')}: {station.eventCount}</div>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('contextPanel.noStationsForType')}</p>
            )}
          </div>

          {/* Recent Events Section */}
          <div className="mb-4" data-testid="type-drill-down-recent-events">
            <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
              <Clock className="inline h-3 w-3 mr-1" />
              {t('contextPanel.recentEvents')}
            </h4>
            {isLoadingTypeEvents ? (
              <div className="space-y-1.5">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded" />
                ))}
              </div>
            ) : recentEventsForType.length > 0 ? (
              <div className="space-y-1.5">
                {recentEventsForType.map((event) => {
                  const { time, date } = formatDateTime(event.downtimeStartDatetime);
                  const durationMinutes = Math.round(event.downtimeDuration / 60);
                  return (
                    <div
                      key={event.id}
                      className={cn(
                        "p-2 rounded border border-border bg-muted/40"
                      )}
                      data-testid={`type-event-${event.id}`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium">{time}</div>
                          <div className="text-[10px] text-muted-foreground">{date}</div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <div className="text-xs font-medium text-foreground">
                            {formatDurationMinutes(durationMinutes)}
                          </div>
                        </div>
                      </div>
                      {event.productionStation && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          Station: {event.productionStation}
                        </div>
                      )}
                      {event.downtimeDescription && (
                        <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                          {event.downtimeDescription}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('contextPanel.noRecentEvents')}</p>
            )}
          </div>
        </div>
      )}

      {selectedHour !== null && selectedHour !== undefined && (
        <div className="mt-6 pt-4 border-t border-border" data-testid="selected-hour-info">
          <h3 className="text-sm font-medium mb-2">{t('contextPanel.selectedHour')}</h3>
          <p className="text-muted-foreground text-sm">
            {selectedHour.toString().padStart(2, '0')}:00 - {(selectedHour + 1).toString().padStart(2, '0')}:00
          </p>
        </div>
      )}
    </div>
  );
}
