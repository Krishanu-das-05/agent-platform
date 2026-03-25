import { useState, useMemo, useCallback } from "react";

import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { formatDateShort, formatDateRange } from "@/lib/domain";
import { getCurrentLocale } from "@/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useVariance } from "@/lib/variance-context";
import { cn, formatNumber } from "@/lib/utils";
import {
  CalendarDays,
  X,
  Filter,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  ExternalLink,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { DateRange } from "react-day-picker";
import type { CompareResult } from "@shared/schema";

interface ComparePeriod {
  from: string;
  to: string;
}

interface QuickPreset {
  id: string;
  labelKey: string;
  getPeriods: (latestDate: string) => { periodA: ComparePeriod; periodB: ComparePeriod };
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    id: "todayVsYesterday",
    labelKey: "compare.todayVsYesterday",
    getPeriods: (latestDate: string) => {
      const today = new Date(latestDate);
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      return {
        periodA: { from: latestDate, to: latestDate },
        periodB: { from: yesterday.toISOString().split("T")[0], to: yesterday.toISOString().split("T")[0] },
      };
    },
  },
  {
    id: "thisWeekVsLastWeek",
    labelKey: "compare.thisWeekVsLastWeek",
    getPeriods: (latestDate: string) => {
      const today = new Date(latestDate);
      const dayOfWeek = today.getDay();
      const startOfThisWeek = new Date(today);
      startOfThisWeek.setDate(today.getDate() - dayOfWeek);
      const endOfLastWeek = new Date(startOfThisWeek);
      endOfLastWeek.setDate(endOfLastWeek.getDate() - 1);
      const startOfLastWeek = new Date(endOfLastWeek);
      startOfLastWeek.setDate(endOfLastWeek.getDate() - 6);
      return {
        periodA: { from: startOfThisWeek.toISOString().split("T")[0], to: latestDate },
        periodB: { from: startOfLastWeek.toISOString().split("T")[0], to: endOfLastWeek.toISOString().split("T")[0] },
      };
    },
  },
  {
    id: "thisMonthVsLastMonth",
    labelKey: "compare.thisMonthVsLastMonth",
    getPeriods: (latestDate: string) => {
      const today = new Date(latestDate);
      const startOfThisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const endOfLastMonth = new Date(startOfThisMonth);
      endOfLastMonth.setDate(endOfLastMonth.getDate() - 1);
      const startOfLastMonth = new Date(endOfLastMonth.getFullYear(), endOfLastMonth.getMonth(), 1);
      return {
        periodA: { from: startOfThisMonth.toISOString().split("T")[0], to: latestDate },
        periodB: { from: startOfLastMonth.toISOString().split("T")[0], to: endOfLastMonth.toISOString().split("T")[0] },
      };
    },
  },
];

interface PeriodPickerProps {
  label: string;
  period: ComparePeriod;
  onChange: (period: ComparePeriod) => void;
  testId: string;
}

function PeriodPicker({ label, period, onChange, testId }: PeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const fromDate = new Date(period.from);
  const toDate = new Date(period.to);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground font-medium">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="min-w-[180px] justify-start text-left font-normal gap-2"
            data-testid={testId}
          >
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            <span>{formatDateRange(period.from, period.to, getCurrentLocale())}</span>
            <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="range"
            selected={{ from: fromDate, to: toDate }}
            onSelect={(range: DateRange | undefined) => {
              if (range?.from && range?.to) {
                onChange({
                  from: range.from.toISOString().split("T")[0],
                  to: range.to.toISOString().split("T")[0],
                });
                setOpen(false);
              } else if (range?.from) {
                onChange({
                  from: range.from.toISOString().split("T")[0],
                  to: range.from.toISOString().split("T")[0],
                });
              }
            }}
            numberOfMonths={2}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

interface RankingRowProps {
  name: string;
  durationA: number;
  durationB: number;
  delta: number;
  onClick: () => void;
  isSelected: boolean;
  testId: string;
  onAskAI?: () => void;
  askAiTitle?: string;
}

function RankingRow({ name, durationA, durationB, delta, onClick, isSelected, testId, onAskAI, askAiTitle }: RankingRowProps) {
  const isWorse = delta > 0;
  return (
    <div className="flex items-center gap-1">
      <button
        className={cn(
          "flex-1 flex items-center justify-between gap-2 p-2 rounded-md text-left transition-colors",
          isSelected ? "bg-primary/10 border border-primary/30" : "hover-elevate"
        )}
        onClick={onClick}
        data-testid={testId}
      >
        <span className="text-sm truncate flex-1" title={name}>
          {name.length > 20 ? name.slice(0, 20) + "..." : name}
        </span>
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span className="text-muted-foreground">{durationA.toFixed(1)}</span>
          <ArrowRight className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground">{durationB.toFixed(1)}</span>
          <span
            className={cn(
              "font-medium min-w-[50px] text-right",
              isWorse ? "text-red-500" : "text-green-500"
            )}
          >
            {delta > 0 ? "+" : ""}{delta.toFixed(1)}
          </span>
        </div>
      </button>
      {onAskAI && (
        <Button
          variant="ghost"
          size="icon"
          onClick={(e) => { e.stopPropagation(); onAskAI(); }}
          title={askAiTitle}
          data-testid={`${testId}-ask-ai`}
        >
          <Sparkles className="h-3.5 w-3.5 text-violet-400" />
        </Button>
      )}
    </div>
  );
}

interface CompareTrendData {
  dayNumber: number;
  dateA: string;
  dateB: string;
  hoursA: number;
  hoursB: number;
  delta: number;
}

export default function CompareView() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const {
    dayA,
    dayB,
    setDayA,
    setDayB,
    setSelectedType,
    setSelectedStation,
    setCompareReturnState,
    compareScope,
    setCompareScope,
    setIsExplicitDateSelection,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
    setPendingCopilotMessage,
  } = useVariance();

  const { data: dateRangeData } = useQuery<{ recommended: { from: string; to: string } }>({
    queryKey: ["/api/date-range"],
  });

  const latestDate = dateRangeData?.recommended?.to || new Date().toISOString().split("T")[0];

  const [periodA, setPeriodA] = useState<ComparePeriod>(() => {
    if (compareScope?.periodA) {
      return compareScope.periodA;
    }
    const today = new Date(latestDate);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 6);
    return { from: weekAgo.toISOString().split("T")[0], to: latestDate };
  });

  const [periodB, setPeriodB] = useState<ComparePeriod>(() => {
    if (compareScope?.periodB) {
      return compareScope.periodB;
    }
    const today = new Date(latestDate);
    const twoWeeksAgo = new Date(today);
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 13);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    return { from: twoWeeksAgo.toISOString().split("T")[0], to: weekAgo.toISOString().split("T")[0] };
  });

  const [focusType, setFocusType] = useState<string | null>(null);
  const [focusStation, setFocusStation] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>("");

  const hasFilters = focusType !== null || focusStation !== null;

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("aFrom", periodA.from);
    params.set("aTo", periodA.to);
    params.set("bFrom", periodB.from);
    params.set("bTo", periodB.to);
    if (focusType) params.set("types", focusType);
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  }, [periodA, periodB, focusType, includePlanned, includeAbnehmer, includeZubringer]);

  const { data: compareData, isLoading } = useQuery<CompareResult>({
    queryKey: ["/api/compare", periodA.from, periodA.to, periodB.from, periodB.to, focusType, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const response = await fetch(`/api/compare?${buildQueryParams()}`);
      if (!response.ok) throw new Error("Failed to fetch compare data");
      return response.json();
    },
    enabled: !!periodA && !!periodB,
  });

  const trendData = useMemo(() => {
    if (!compareData?.trend) return [];
    return compareData.trend.map(t => ({
      dayNumber: t.dayNumber,
      dateA: t.dateA,
      dateB: t.dateB,
      hoursA: t.hoursA,
      hoursB: t.hoursB,
      delta: t.delta
    }));
  }, [compareData]);

  const typesGotWorse = useMemo(() => {
    if (!compareData?.typeChanges) return [];
    return compareData.typeChanges
      .filter((t) => t.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 5);
  }, [compareData]);

  const typesGotBetter = useMemo(() => {
    if (!compareData?.typeChanges) return [];
    return compareData.typeChanges
      .filter((t) => t.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 5);
  }, [compareData]);

  const stationsGotWorse = useMemo(() => {
    if (!compareData?.stationChanges) return [];
    return compareData.stationChanges
      .filter((s) => s.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 5);
  }, [compareData]);

  const stationsGotBetter = useMemo(() => {
    if (!compareData?.stationChanges) return [];
    return compareData.stationChanges
      .filter((s) => s.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 5);
  }, [compareData]);

  const handlePresetSelect = (presetId: string) => {
    setSelectedPreset(presetId);
    const preset = QUICK_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      const { periodA: newA, periodB: newB } = preset.getPeriods(latestDate);
      setPeriodA(newA);
      setPeriodB(newB);
      setCompareScope(newA, newB);
    }
  };

  const handleClearFilters = () => {
    setFocusType(null);
    setFocusStation(null);
  };

  const handleTypeClick = (type: string) => {
    if (focusType === type) {
      setFocusType(null);
    } else {
      setFocusType(type);
    }
  };

  const handleStationClick = (station: string) => {
    if (focusStation === station) {
      setFocusStation(null);
    } else {
      setFocusStation(station);
    }
  };

  const handleAskAI = useCallback((itemName: string, itemType: "type" | "station") => {
    const periodDesc = `${periodA.from} to ${periodA.to} vs ${periodB.from} to ${periodB.to}`;
    const question = itemType === "type"
      ? `Why did "${itemName}" downtime get worse comparing ${periodDesc}? What changed?`
      : `Why did Station ${itemName} get worse comparing ${periodDesc}? What are the main issues?`;
    setPendingCopilotMessage(question);
  }, [periodA, periodB, setPendingCopilotMessage]);

  const navigateWithContext = (path: string, period: ComparePeriod) => {
    setCompareReturnState({
      focusType,
      focusStation,
      periodA,
      periodB,
    });
    setDayA(period.to);
    setDayB(period.from);
    setIsExplicitDateSelection(true);
    if (focusType) setSelectedType(focusType);
    if (focusStation) setSelectedStation(focusStation);
    setLocation(path);
  };

  const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ payload: CompareTrendData }>; label?: string }) => {
    if (!active || !payload?.length) return null;
    const dataPoint = payload[0]?.payload as CompareTrendData;
    if (!dataPoint) return null;

    return (
      <div className="bg-popover border border-border rounded-lg p-3 shadow-lg">
        <p className="text-sm font-medium mb-2">{t('compare.day', { number: label })}</p>
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-blue-500" />
              <span className="text-muted-foreground">{formatDateShort(dataPoint.dateA, getCurrentLocale())}</span>
            </div>
            <span className="font-medium tabular-nums">{dataPoint.hoursA}h</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-orange-500" />
              <span className="text-muted-foreground">{formatDateShort(dataPoint.dateB, getCurrentLocale())}</span>
            </div>
            <span className="font-medium tabular-nums">{dataPoint.hoursB}h</span>
          </div>
          <div className="border-t border-border pt-1.5 mt-1.5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">{t('calendar.delta')}</span>
              <span
                className={cn(
                  "font-medium tabular-nums",
                  dataPoint.delta > 0 ? "text-red-500" : "text-green-500"
                )}
              >
                {dataPoint.delta > 0 ? "+" : ""}{dataPoint.delta}h
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="px-6 py-4 space-y-4 overflow-y-auto scrollbar-hidden h-full" data-testid="compare-view">
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-4">
            <PeriodPicker
              label={t('compare.periodA')}
              period={periodA}
              onChange={(p) => {
                setPeriodA(p);
                setCompareScope(p, periodB);
              }}
              testId="picker-period-a"
            />
            <PeriodPicker
              label={t('compare.periodB')}
              period={periodB}
              onChange={(p) => {
                setPeriodB(p);
                setCompareScope(periodA, p);
              }}
              testId="picker-period-b"
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground font-medium">{t('compare.quickCompare')}</span>
              <Select value={selectedPreset} onValueChange={handlePresetSelect}>
                <SelectTrigger className="min-w-[200px]" data-testid="select-quick-compare">
                  <SelectValue placeholder={t('compare.selectPreset')} />
                </SelectTrigger>
                <SelectContent>
                  {QUICK_PRESETS.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {t(preset.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {hasFilters && (
        <div
          className="flex items-center gap-2 flex-wrap p-3 bg-muted/30 rounded-md border border-border"
          data-testid="focus-bar"
        >
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">{t('filters.focus')}</span>

          {focusType && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="chip-type">
              {t('filters.type')} {focusType.length > 15 ? focusType.slice(0, 15) + "..." : focusType}
              <button onClick={() => setFocusType(null)} className="ml-0.5" data-testid="clear-type">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}

          {focusStation && (
            <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="chip-station">
              {t('filters.station')} {focusStation}
              <button onClick={() => setFocusStation(null)} className="ml-0.5" data-testid="clear-station">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={handleClearFilters}
            className="text-xs h-6"
            data-testid="button-clear-all"
          >
            {t('filters.clearAll')}
          </Button>

          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateWithContext("/", periodA)}
              className="text-xs gap-1"
              data-testid="button-calendar-a"
            >
              <ExternalLink className="h-3 w-3" />
              {t('compare.calendarA')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateWithContext("/", periodB)}
              className="text-xs gap-1"
              data-testid="button-calendar-b"
            >
              <ExternalLink className="h-3 w-3" />
              {t('compare.calendarB')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateWithContext("/stations", periodA)}
              className="text-xs gap-1"
              data-testid="button-stations-a"
            >
              <ExternalLink className="h-3 w-3" />
              {t('compare.stationsA')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateWithContext("/stations", periodB)}
              className="text-xs gap-1"
              data-testid="button-stations-b"
            >
              <ExternalLink className="h-3 w-3" />
              {t('compare.stationsB')}
            </Button>
          </div>
        </div>
      )}

      <Card data-testid="card-trend-chart">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-medium">
            {t('compare.aVsBTrend')}{focusType ? ` — ${focusType}` : ""}
            {focusStation ? ` ${t('compare.atStation', { id: focusStation })}` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="dayNumber"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(value) => `${t('compare.day', { number: value })}`}
                    dy={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(value) => `${value}h`}
                    dx={-10}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    height={36}
                    iconType="circle"
                    iconSize={8}
                  />
                  <Line
                    type="monotone"
                    dataKey="hoursA"
                    name={`${t('compare.periodA')} (${formatDateRange(periodA.from, periodA.to, getCurrentLocale())})`}
                    stroke="hsl(210, 100%, 50%)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: "hsl(210, 100%, 50%)" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="hoursB"
                    name={`${t('compare.periodB')} (${formatDateRange(periodB.from, periodB.to, getCurrentLocale())})`}
                    stroke="hsl(25, 95%, 53%)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: "hsl(25, 95%, 53%)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="card-metrics-table">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-medium">{t('compare.keyMetrics')}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('compare.metric')}</TableHead>
                  <TableHead className="text-right">{t('compare.periodA')}</TableHead>
                  <TableHead className="text-right">{t('compare.periodB')}</TableHead>
                  <TableHead className="text-right">{t('compare.change')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">{t('compare.actual')}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodA?.kpi?.actual ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodB?.kpi?.actual ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span
                      className={cn(
                        "font-medium",
                        (compareData?.delta?.actual ?? 0) > 0
                          ? "text-green-500"
                          : (compareData?.delta?.actual ?? 0) < 0
                          ? "text-red-500"
                          : "text-muted-foreground"
                      )}
                    >
                      {(compareData?.delta?.actual ?? 0) > 0 ? "+" : ""}
                      {formatNumber(compareData?.delta?.actual ?? 0)}
                    </span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t('compare.plan')}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodA?.kpi?.planned ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodB?.kpi?.planned ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span
                      className={cn(
                        "font-medium",
                        (compareData?.delta?.plan ?? 0) > 0
                          ? "text-green-500"
                          : (compareData?.delta?.plan ?? 0) < 0
                          ? "text-red-500"
                          : "text-muted-foreground"
                      )}
                    >
                      {(compareData?.delta?.plan ?? 0) > 0 ? "+" : ""}
                      {formatNumber(compareData?.delta?.plan ?? 0)}
                    </span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">{t('compare.deltaActualPlan')}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodA?.kpi?.delta ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(compareData?.periodB?.kpi?.delta ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span
                      className={cn(
                        "font-medium",
                        (compareData?.delta?.delta ?? 0) > 0
                          ? "text-green-500"
                          : (compareData?.delta?.delta ?? 0) < 0
                          ? "text-red-500"
                          : "text-muted-foreground"
                      )}
                    >
                      {(compareData?.delta?.delta ?? 0) > 0 ? "+" : ""}
                      {formatNumber(compareData?.delta?.delta ?? 0)}
                    </span>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card data-testid="card-types-worse">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base font-medium">{t('compare.typesGotWorse')}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : typesGotWorse.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">{t('compare.noTypesWorse')}</p>
            ) : (
              <div className="space-y-1">
                {typesGotWorse.map((t_item, idx) => (
                  <RankingRow
                    key={t_item.type}
                    name={t_item.type}
                    durationA={t_item.durationA}
                    durationB={t_item.durationB}
                    delta={t_item.delta}
                    onClick={() => handleTypeClick(t_item.type)}
                    isSelected={focusType === t_item.type}
                    testId={`row-type-worse-${idx}`}
                    onAskAI={() => handleAskAI(t_item.type, "type")}
                    askAiTitle={t('compare.askAiAbout')}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-types-better">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-green-500" />
              <CardTitle className="text-base font-medium">{t('compare.typesGotBetter')}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : typesGotBetter.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">{t('compare.noTypesBetter')}</p>
            ) : (
              <div className="space-y-1">
                {typesGotBetter.map((t_item, idx) => (
                  <RankingRow
                    key={t_item.type}
                    name={t_item.type}
                    durationA={t_item.durationA}
                    durationB={t_item.durationB}
                    delta={t_item.delta}
                    onClick={() => handleTypeClick(t_item.type)}
                    isSelected={focusType === t_item.type}
                    testId={`row-type-better-${idx}`}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-stations-worse">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base font-medium">{t('compare.stationsGotWorse')}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : stationsGotWorse.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">{t('compare.noStationsWorse')}</p>
            ) : (
              <div className="space-y-1">
                {stationsGotWorse.map((s, idx) => (
                  <RankingRow
                    key={s.station}
                    name={`Station ${s.station}`}
                    durationA={s.durationA}
                    durationB={s.durationB}
                    delta={s.delta}
                    onClick={() => handleStationClick(s.station)}
                    isSelected={focusStation === s.station}
                    testId={`row-station-worse-${idx}`}
                    onAskAI={() => handleAskAI(s.station, "station")}
                    askAiTitle={t('compare.askAiAbout')}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-stations-better">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-green-500" />
              <CardTitle className="text-base font-medium">{t('compare.stationsGotBetter')}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : stationsGotBetter.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">{t('compare.noStationsBetter')}</p>
            ) : (
              <div className="space-y-1">
                {stationsGotBetter.map((s, idx) => (
                  <RankingRow
                    key={s.station}
                    name={`Station ${s.station}`}
                    durationA={s.durationA}
                    durationB={s.durationB}
                    delta={s.delta}
                    onClick={() => handleStationClick(s.station)}
                    isSelected={focusStation === s.station}
                    testId={`row-station-better-${idx}`}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card data-testid="card-drill-navigation">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <ExternalLink className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base font-medium">{t('compare.drillDown')}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">
            {t('compare.drillDownDescription')}
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => navigateWithContext("/", periodA)}
              data-testid="drill-calendar-a"
            >
              <CalendarDays className="h-4 w-4" />
              {t('compare.calendarA')}
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => navigateWithContext("/", periodB)}
              data-testid="drill-calendar-b"
            >
              <CalendarDays className="h-4 w-4" />
              {t('compare.calendarB')}
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => navigateWithContext("/stations", periodA)}
              data-testid="drill-stations-a"
            >
              <Filter className="h-4 w-4" />
              {t('compare.stationsA')}
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => navigateWithContext("/stations", periodB)}
              data-testid="drill-stations-b"
            >
              <Filter className="h-4 w-4" />
              {t('compare.stationsB')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
