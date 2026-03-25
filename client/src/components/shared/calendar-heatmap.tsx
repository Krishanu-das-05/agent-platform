import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { useVariance } from "@/lib/variance-context";
import { useLocale } from "@/i18n";
import type { CalendarDay } from "@shared/schema";

interface CalendarHeatmapProps {
  data: CalendarDay[];
  onDayClick: (day: CalendarDay) => void;
  onMonthChange?: (monthStart: string, monthEnd: string) => void;
  minDate?: string;
}

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function CalendarHeatmap({ data, onDayClick, onMonthChange, minDate }: CalendarHeatmapProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [monthOffset, setMonthOffset] = useState(0);
  const { isDateInCoverage } = useVariance();

  const { calendarWeeks, currentMonthLabel, minDelta, maxDelta, monthStartDate, monthEndDate } = useMemo(() => {
    if (!data || data.length === 0) {
      return { calendarWeeks: [], currentMonthLabel: "", minDelta: 0, maxDelta: 0, monthStartDate: "", monthEndDate: "" };
    }

    const minDelta = Math.min(...data.map(d => d.delta));
    const maxDelta = Math.max(...data.map(d => d.delta));

    const daysByDate = new Map(data.map(d => [d.date, d]));
    
    const dates = data.map(d => new Date(d.date));
    const baseDate = new Date(Math.max(...dates.map(d => d.getTime())));
    
    const targetMonth = new Date(baseDate);
    targetMonth.setMonth(targetMonth.getMonth() + monthOffset);
    
    const monthLabel = targetMonth.toLocaleDateString(locale, { 
      month: "long", 
      year: "numeric" 
    });

    const firstOfMonth = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
    const lastOfMonth = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0);

    const startOfWeek = new Date(firstOfMonth);
    const dayOfWeek = startOfWeek.getDay();
    startOfWeek.setDate(startOfWeek.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));

    const endOfWeek = new Date(lastOfMonth);
    const endDayOfWeek = endOfWeek.getDay();
    if (endDayOfWeek !== 0) {
      endOfWeek.setDate(endOfWeek.getDate() + (7 - endDayOfWeek));
    }

    const weeks: { weekNumber: number; days: (CalendarDay | null)[] }[] = [];
    let currentDate = new Date(startOfWeek);

    while (currentDate <= endOfWeek) {
      const weekNum = getWeekNumber(currentDate);
      const week: (CalendarDay | null)[] = [];

      for (let i = 0; i < 7; i++) {
        const dateStr = toLocalDateStr(currentDate);
        week.push(daysByDate.get(dateStr) || null);
        currentDate.setDate(currentDate.getDate() + 1);
      }

      weeks.push({ weekNumber: weekNum, days: week });
    }

    return { 
      calendarWeeks: weeks, 
      currentMonthLabel: monthLabel, 
      minDelta, 
      maxDelta,
      monthStartDate: toLocalDateStr(firstOfMonth),
      monthEndDate: toLocalDateStr(lastOfMonth)
    };
  }, [data, monthOffset, locale]);

  // Notify parent when month changes so it can update queries
  useEffect(() => {
    if (onMonthChange && monthStartDate && monthEndDate) {
      onMonthChange(monthStartDate, monthEndDate);
    }
  }, [monthStartDate, monthEndDate, onMonthChange]);

  const getDayColor = (delta: number): string => {
    // Use only negative deltas for loss coloring scale (relative to worst day)
    const minNegative = Math.min(minDelta, 0);
    const maxPositive = Math.max(maxDelta, 0);
    
    if (delta >= 0) {
      // Green for positive/neutral days
      // Scale from 20% to 80% based on how good relative to best day
      const normalizedValue = maxPositive > 0 ? delta / maxPositive : 0;
      const intensity = 0.2 + (normalizedValue * 0.6);
      return `hsl(142.1 76.2% 36.3% / ${Math.round(intensity * 100)}%)`;
    } else {
      // Red for negative days
      // Scale from 30% (small loss) to 100% (worst loss) - relative coloring
      const normalizedLoss = minNegative < 0 ? Math.abs(delta) / Math.abs(minNegative) : 0;
      const intensity = 0.3 + (normalizedLoss * 0.7);
      return `hsl(0 84.2% 60.2% / ${Math.round(intensity * 100)}%)`;
    }
  };

  const formatFullDate = (d: string) => {
    return new Date(d).toLocaleDateString(locale, { 
      weekday: "short",
      month: "short", 
      day: "numeric",
      year: "numeric"
    });
  };

  const isPrevDisabled = useMemo(() => {
    if (!minDate || !data || data.length === 0) return false;
    const dates = data.map(d => new Date(d.date));
    const baseDate = new Date(Math.max(...dates.map(d => d.getTime())));
    const targetMonth = new Date(baseDate);
    targetMonth.setMonth(targetMonth.getMonth() + monthOffset - 1);
    const targetMonthStart = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
    const minDateObj = new Date(minDate);
    const minMonth = new Date(minDateObj.getFullYear(), minDateObj.getMonth(), 1);
    return targetMonthStart < minMonth;
  }, [minDate, data, monthOffset]);

  if (!data || data.length === 0) {
    return (
      <Card className="p-5" data-testid="calendar-heatmap-section">
        <p className="text-muted-foreground text-center py-8">{t('heatmap.noData')}</p>
      </Card>
    );
  }

  return (
    <Card className="p-3" data-testid="calendar-heatmap-section">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => setMonthOffset(prev => prev - 1)}
            disabled={isPrevDisabled}
            data-testid="button-prev-month"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs font-medium min-w-[110px] text-center">
            {currentMonthLabel}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => setMonthOffset(prev => prev + 1)}
            disabled={monthOffset >= 0}
            data-testid="button-next-month"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
          <div className="flex items-center gap-0.5">
            <div className="w-2 h-2 rounded-sm bg-green-500/80" />
            <span>{t('heatmap.good')}</span>
          </div>
          <div className="flex items-center gap-0.5">
            <div className="w-2 h-2 rounded-sm bg-muted" />
            <span>{t('heatmap.neutral')}</span>
          </div>
          <div className="flex items-center gap-0.5">
            <div className="w-2 h-2 rounded-sm bg-destructive/80" />
            <span>{t('heatmap.loss')}</span>
          </div>
        </div>
      </div>

      <div>
        <div>
          <div className="grid grid-cols-[2rem_repeat(7,1fr)] gap-0.5 mb-1.5">
            <div className="text-[10px] text-muted-foreground font-medium">{t('heatmap.week')}</div>
            {[t('heatmap.dayMo'), t('heatmap.dayTu'), t('heatmap.dayWe'), t('heatmap.dayTh'), t('heatmap.dayFr'), t('heatmap.daySa'), t('heatmap.daySu')].map(day => (
              <div key={day} className="text-[10px] text-muted-foreground text-center">{day}</div>
            ))}
          </div>

          {calendarWeeks.map((week, weekIdx) => (
            <div key={weekIdx} className="grid grid-cols-[2rem_repeat(7,1fr)] gap-0.5 mb-0.5">
              <div className="text-[10px] text-muted-foreground font-mono flex items-center">
                W{week.weekNumber}
              </div>
              {week.days.map((day, dayIdx) => {
                const inCoverage = day ? isDateInCoverage(day.date) : false;
                const isDisabled = !day || !inCoverage;
                
                return (
                  <Tooltip key={dayIdx}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => day && inCoverage && onDayClick(day)}
                        disabled={isDisabled}
                        className={cn(
                          "aspect-square rounded transition-all flex flex-col items-center justify-center border border-border relative",
                          day && inCoverage ? "hover-elevate cursor-pointer" : "cursor-not-allowed",
                          !day && "bg-muted/30",
                          day && !inCoverage && "opacity-40"
                        )}
                        style={day && inCoverage ? { backgroundColor: getDayColor(day.delta) } : day ? { backgroundColor: "hsl(var(--muted))" } : undefined}
                        data-testid={day ? `heatmap-day-${day.date}` : undefined}
                      >
                        {day && (
                          <>
                            <span className={cn(
                              "text-[11px] font-medium leading-none",
                              inCoverage ? "text-foreground dark:text-white" : "text-muted-foreground"
                            )}>
                              {new Date(day.date).getDate()}
                            </span>
                            {inCoverage ? (
                              <span className="text-[9px] leading-none text-foreground dark:text-white">
                                {day.delta > 0 ? "+" : ""}{day.delta}
                              </span>
                            ) : (
                              <AlertTriangle className="h-2.5 w-2.5 text-muted-foreground" />
                            )}
                          </>
                        )}
                      </button>
                    </TooltipTrigger>
                    {day && (
                      <TooltipContent>
                        <div className="space-y-1">
                          <p className="font-medium">{formatFullDate(day.date)}</p>
                          {!inCoverage && (
                            <p className="text-xs text-amber-500">{t('heatmap.noDataForDate')}</p>
                          )}
                          <div className="flex items-center justify-between gap-4 text-sm">
                            <span className="text-muted-foreground">{t('calendar.actual')}:</span>
                            <span>{day.actual}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 text-sm">
                            <span className="text-muted-foreground">{t('calendar.plan')}:</span>
                            <span>{day.plan}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 text-sm">
                            <span className="text-muted-foreground">{t('calendar.delta')}:</span>
                            <span className={day.delta < 0 ? "text-destructive" : "text-green-500"}>
                              {day.delta > 0 ? "+" : ""}{day.delta}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 text-sm">
                            <span className="text-muted-foreground">{t('units.events')}:</span>
                            <span>{day.eventCount}</span>
                          </div>
                        </div>
                      </TooltipContent>
                    )}
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
