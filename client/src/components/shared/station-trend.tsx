import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { TrendingDown } from "lucide-react";
import { useLocale } from "@/i18n";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface TrendDataPoint {
  date: string;
  carsLost: number;
  minutes: number;
}

interface MonthlyAggregation {
  monthKey: string;
  monthLabel: string;
  dateRange: string;
  totalCarsLost: number;
  totalMinutes: number;
}

interface StationTrendProps {
  data: TrendDataPoint[];
  title?: string;
  className?: string;
}

function aggregateByMonth(data: TrendDataPoint[], locale: string): MonthlyAggregation[] {
  const monthMap = new Map<string, { dates: string[]; carsLost: number; minutes: number }>();

  data.forEach((point) => {
    const date = new Date(point.date);
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    
    const existing = monthMap.get(monthKey) || { dates: [], carsLost: 0, minutes: 0 };
    existing.dates.push(point.date);
    existing.carsLost += point.carsLost;
    existing.minutes += point.minutes;
    monthMap.set(monthKey, existing);
  });

  return Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, data]) => {
      const sortedDates = data.dates.sort();
      const firstDate = new Date(sortedDates[0]);
      const lastDate = new Date(sortedDates[sortedDates.length - 1]);
      
      const monthLabel = firstDate.toLocaleDateString(locale, { month: "short", year: "numeric" });
      const dateRange = `${firstDate.toLocaleDateString(locale, { month: "short", day: "numeric" })} - ${lastDate.toLocaleDateString(locale, { month: "short", day: "numeric" })}`;

      return {
        monthKey,
        monthLabel,
        dateRange,
        totalCarsLost: data.carsLost,
        totalMinutes: data.minutes,
      };
    });
}

export function StationTrend({ data, title = "Monthly Trend", className }: StationTrendProps) {
  const locale = useLocale();
  const monthlyData = useMemo(() => aggregateByMonth(data, locale), [data, locale]);

  if (data.length === 0 || monthlyData.length === 0) {
    return (
      <Card className={cn("p-4", className)}>
        <h4 className="text-xs text-muted-foreground mb-2">{title}</h4>
        <p className="text-xs text-muted-foreground">No trend data available</p>
      </Card>
    );
  }

  const maxCars = Math.max(...monthlyData.map((d) => d.totalCarsLost), 1);
  const maxMinutes = Math.max(...monthlyData.map((d) => d.totalMinutes), 1);

  return (
    <Card className={cn("p-4", className)} data-testid="station-trend">
      <h4 className="text-xs font-medium mb-3 flex items-center gap-2">
        <TrendingDown className="h-3.5 w-3.5 text-muted-foreground" />
        {title}
      </h4>

      <div className="space-y-3">
        <MonthlyTrendRow
          label="Cars Lost"
          data={monthlyData}
          valueKey="totalCarsLost"
          max={maxCars}
          color="hsl(0, 70%, 50%)"
        />
        <MonthlyTrendRow
          label="Minutes"
          data={monthlyData}
          valueKey="totalMinutes"
          max={maxMinutes}
          color="hsl(35, 90%, 50%)"
        />
      </div>

      <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
        <span>{monthlyData[0]?.monthLabel || ""}</span>
        <span>{monthlyData[monthlyData.length - 1]?.monthLabel || ""}</span>
      </div>
    </Card>
  );
}

function MonthlyTrendRow({
  label,
  data,
  valueKey,
  max,
  color,
}: {
  label: string;
  data: MonthlyAggregation[];
  valueKey: "totalCarsLost" | "totalMinutes";
  max: number;
  color: string;
}) {
  const latestValue = data[data.length - 1]?.[valueKey] || 0;

  return (
    <div className="flex items-center gap-3">
      <span className="text-[10px] text-muted-foreground w-16">{label}</span>
      <div className="flex-1 h-8 flex items-end gap-1" data-testid={`trend-row-${label.toLowerCase().replace(' ', '-')}`}>
        {data.map((month, idx) => {
          const value = month[valueKey];
          const heightPercent = (value / max) * 100;
          
          return (
            <Tooltip key={month.monthKey}>
              <TooltipTrigger asChild>
                <div
                  className="flex-1 rounded-t-sm transition-all cursor-pointer hover:opacity-80"
                  style={{
                    height: `${heightPercent}%`,
                    backgroundColor: color,
                    opacity: 0.5 + (idx / data.length) * 0.5,
                    minHeight: value > 0 ? "4px" : "0",
                  }}
                  data-testid={`trend-bar-${month.monthKey}`}
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <div className="font-medium">{month.monthLabel}</div>
                <div className="text-muted-foreground">{month.dateRange}</div>
                <div className="mt-1">
                  {valueKey === "totalCarsLost" 
                    ? `${Math.round(value)} cars lost`
                    : `${Math.round(value)} minutes`
                  }
                </div>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      <span className="text-xs tabular-nums font-medium w-10 text-right">{Math.round(latestValue)}</span>
    </div>
  );
}
