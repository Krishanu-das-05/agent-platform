import { useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card } from "@/components/ui/card";
import { formatNumber, formatDate } from "@/lib/utils";
import type { TrendDataPoint } from "@shared/schema";

interface TrendChartProps {
  data: TrendDataPoint[];
  title?: string;
}

export function TrendChart({ data, title }: TrendChartProps) {
  const chartData = useMemo(() => {
    return data.map((point) => ({
      ...point,
      displayDate: formatDate(point.date),
    }));
  }, [data]);

  const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ color: string; name: string; value: number }>; label?: string }) => {
    if (!active || !payload?.length) return null;
    
    return (
      <div className="bg-popover border border-popover-border rounded-lg p-3 shadow-lg">
        <p className="text-sm font-medium mb-2">{label}</p>
        <div className="space-y-1">
          {payload.map((entry: { color: string; name: string; value: number }, index: number) => (
            <div key={index} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="text-sm text-muted-foreground">{entry.name}</span>
              </div>
              <span className="text-sm font-medium tabular-nums">
                {formatNumber(entry.value)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <Card className="p-6" data-testid="chart-trend">
      {title && (
        <h3 className="text-lg font-medium mb-6">{title}</h3>
      )}
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="colorPlanned" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(171, 100%, 35%)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="hsl(171, 100%, 35%)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorActual" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(210, 100%, 42%)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="hsl(210, 100%, 42%)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorDelta" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(0, 72%, 51%)" stopOpacity={0.5} />
                <stop offset="95%" stopColor="hsl(0, 72%, 51%)" stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <CartesianGrid 
              strokeDasharray="3 3" 
              vertical={false} 
              stroke="hsl(var(--border))"
            />
            <XAxis 
              dataKey="displayDate" 
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
              dy={10}
            />
            <YAxis 
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(value) => formatNumber(value)}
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
            <Area
              type="monotone"
              dataKey="planned"
              name="Planned"
              stroke="hsl(171, 100%, 35%)"
              strokeWidth={2}
              fill="url(#colorPlanned)"
            />
            <Area
              type="monotone"
              dataKey="actual"
              name="Actual"
              stroke="hsl(210, 100%, 42%)"
              strokeWidth={2}
              fill="url(#colorActual)"
            />
            <Area
              type="monotone"
              dataKey="delta"
              name="Delta (Loss)"
              stroke="hsl(0, 72%, 51%)"
              strokeWidth={2}
              strokeDasharray="5 5"
              fill="url(#colorDelta)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
