import { useMemo, useEffect, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useVariance } from "@/lib/variance-context";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { Factory, ArrowLeft, X } from "lucide-react";
import type { DateRange } from "react-day-picker";

interface CalendarSummary {
  actual: number;
  plan: number;
  delta: number;
  availability: number;
  period: string;
}

const DATE_PRESET_KEYS = [
  { key: "calendar.today", days: 0 },
  { key: "calendar.yesterday", days: 1 },
  { key: "calendar.last7d", days: 7 },
  { key: "calendar.last30d", days: 30 },
];

export default function CalendarView() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();

  const { 
    dayA, 
    dayB, 
    metricMode, 
    setDayA, 
    setDayB,
    setSelectedDay,
    setSelectedStation,
    setSelectedType,
    setSelectedHour,
    selectedDay,
    datePreset,
    setDatePreset,
    clearAllFilters,
    compareReturnState,
    setCompareReturnState,
    isFromCompare,
    includePlanned,
    includeAbnehmer,
    includeZubringer,
    setIsExplicitDateSelection,
  } = useVariance();

  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>(undefined);

  const { data: dateRangeData } = useQuery<{ recommended: { from: string; to: string }; windowDays: number | null }>({
    queryKey: ["/api/date-range"],
  });

  useEffect(() => {
    if (dateRangeData?.recommended && !dayA) {
      setDayA(dateRangeData.recommended.to);
      setDayB(dateRangeData.recommended.from);
    }
  }, [dateRangeData, dayA, setDayA, setDayB]);

  const getLatestDate = () => {
    return dateRangeData?.recommended?.to || new Date().toISOString().split("T")[0];
  };

  const handlePresetClick = (preset: { key: string; days: number }) => {
    setDatePreset(preset.key);
    setIsExplicitDateSelection(true);
    const latestDate = getLatestDate();
    const today = new Date(latestDate);
    const toDate = new Date(today);
    const fromDate = new Date(today);
    
    if (preset.days === 0) {
      setDayA(today.toISOString().split("T")[0]);
      setDayB(today.toISOString().split("T")[0]);
    } else if (preset.days === 1) {
      fromDate.setDate(fromDate.getDate() - 1);
      setDayA(fromDate.toISOString().split("T")[0]);
      setDayB(fromDate.toISOString().split("T")[0]);
    } else {
      fromDate.setDate(fromDate.getDate() - preset.days);
      setDayA(toDate.toISOString().split("T")[0]);
      setDayB(fromDate.toISOString().split("T")[0]);
    }
    
    clearAllFilters();
  };

  const handleCustomClick = () => {
    if (dayA && dayB) {
      setCustomDateRange({
        from: new Date(dayB),
        to: new Date(dayA),
      });
    }
    setCustomDialogOpen(true);
  };

  const handleApplyCustomRange = () => {
    if (customDateRange?.from && customDateRange?.to) {
      const fromStr = customDateRange.from.toISOString().split("T")[0];
      const toStr = customDateRange.to.toISOString().split("T")[0];
      setDayA(toStr);
      setDayB(fromStr);
      setDatePreset("calendar.custom");
      setIsExplicitDateSelection(true);
      clearAllFilters();
    }
    setCustomDialogOpen(false);
  };

  const buildQueryParams = () => {
    const params = new URLSearchParams();
    if (dayB) params.set("from", dayB);
    if (dayA) params.set("to", dayA);
    if (includePlanned) params.set("includePlanned", "true");
    if (includeAbnehmer === false) params.set("includeAbnehmer", "false");
    if (includeZubringer === false) params.set("includeZubringer", "false");
    return params.toString();
  };

  const { data: summary, isLoading: summaryLoading } = useQuery<CalendarSummary>({
    queryKey: ["/api/calendar/summary", dayB, dayA, includePlanned, includeAbnehmer, includeZubringer],
    queryFn: async () => {
      const res = await fetch(`/api/calendar/summary?${buildQueryParams()}`);
      if (!res.ok) throw new Error("Failed to fetch summary");
      return res.json();
    },
    enabled: !!dayA,
  });

  const metricUnit = metricMode === "cars" ? t('units.cars') : metricMode === "minutes" ? t('units.min') : t('units.events');

  const deltaPercentage = useMemo(() => {
    if (!summary || summary.plan === 0) return 0;
    return Math.round((summary.delta / summary.plan) * 1000) / 10;
  }, [summary]);

  if (!dayA) {
    return (
      <div className="px-6 py-6">
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">{t('calendar.loadingDateRange')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="px-6 py-4 space-y-4" data-testid="calendar-view">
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

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Factory className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">{t('calendar.title')}</h1>
        </div>
        
        <div className="flex gap-2" data-testid="date-presets">
          {DATE_PRESET_KEYS.map((preset) => (
            <Button
              key={preset.key}
              variant={datePreset === preset.key ? "default" : "secondary"}
              size="sm"
              onClick={() => handlePresetClick(preset)}
              data-testid={`preset-${t(preset.key).toLowerCase().replace(/\s+/g, '-')}`}
            >
              {t(preset.key)}
            </Button>
          ))}
          <Button
            variant={datePreset === "calendar.custom" ? "default" : "secondary"}
            size="sm"
            onClick={handleCustomClick}
            data-testid="preset-custom"
          >
            {t('calendar.custom')}
          </Button>
        </div>
      </div>

      <Dialog open={customDialogOpen} onOpenChange={setCustomDialogOpen}>
        <DialogContent className="sm:max-w-fit" data-testid="custom-date-dialog">
          <DialogHeader>
            <DialogTitle>{t('calendar.selectDateRange')}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Calendar
              mode="range"
              selected={customDateRange}
              onSelect={setCustomDateRange}
              numberOfMonths={2}
              defaultMonth={customDateRange?.from || (dayA ? new Date(dayA) : undefined)}
              fromDate={dateRangeData?.windowDays !== null && dateRangeData?.recommended ? new Date(dateRangeData.recommended.from) : undefined}
              toDate={dateRangeData?.windowDays !== null && dateRangeData?.recommended ? new Date(dateRangeData.recommended.to) : undefined}
              data-testid="custom-date-calendar"
            />
            <div className="flex items-center justify-between gap-4">
              <div className="text-sm text-muted-foreground">
                {customDateRange?.from && customDateRange?.to ? (
                  <>
                    {customDateRange.from.toLocaleDateString()} - {customDateRange.to.toLocaleDateString()}
                  </>
                ) : customDateRange?.from ? (
                  <>{t('calendar.selectEndDate')}</>
                ) : (
                  <>{t('calendar.selectStartDate')}</>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setCustomDialogOpen(false)}
                  data-testid="button-cancel-custom"
                >
                  {t('calendar.cancel')}
                </Button>
                <Button
                  onClick={handleApplyCustomRange}
                  disabled={!customDateRange?.from || !customDateRange?.to}
                  data-testid="button-apply-custom"
                >
                  {t('calendar.apply')}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {summaryLoading ? (
        <div className="flex gap-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-20 flex-1" />)}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-3" data-testid="kpi-strip">
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1 truncate">{t('calendar.actual')}</div>
            <div className="text-2xl font-bold truncate">{summary?.actual?.toLocaleString() || 0}</div>
            <div className="text-xs text-muted-foreground truncate">{metricUnit}</div>
          </Card>
          
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1 truncate">{t('calendar.plan')}</div>
            <div className="text-2xl font-bold truncate">{summary?.plan?.toLocaleString() || 0}</div>
            <div className="text-xs text-muted-foreground truncate">{metricUnit}</div>
          </Card>
          
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1 truncate">{t('calendar.delta')}</div>
            <div className={`text-2xl font-bold truncate ${(summary?.delta || 0) < 0 ? 'text-destructive' : 'text-green-500'}`}>
              {(summary?.delta || 0) < 0 ? '' : '+'}{summary?.delta?.toLocaleString() || 0}
            </div>
            <div className="text-xs text-muted-foreground truncate">
              {deltaPercentage > 0 ? '+' : ''}{deltaPercentage}%
            </div>
          </Card>
          
          <Card className="p-4">
            <div className="text-xs text-muted-foreground mb-1 truncate">{t('calendar.availability')}</div>
            <div className="text-2xl font-bold truncate">{summary?.availability?.toFixed(1) || 0}%</div>
            <div className={`text-xs truncate ${(summary?.availability || 0) >= 92 ? 'text-green-500' : 'text-amber-500'}`}>
              {t('calendar.target', { value: 92 })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
