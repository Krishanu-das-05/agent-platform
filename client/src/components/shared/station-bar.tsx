import { cn, formatNumber, formatPercentage } from "@/lib/utils";
import { ChevronRight } from "lucide-react";

interface StationBarProps {
  name: string;
  value: number;
  percentage: number;
  maxValue: number;
  color?: string;
  isSelected?: boolean;
  onClick?: () => void;
}

export function StationBar({
  name,
  value,
  percentage,
  maxValue,
  color = "hsl(210, 100%, 42%)",
  isSelected = false,
  onClick,
}: StationBarProps) {
  const barWidth = maxValue > 0 ? (value / maxValue) * 100 : 0;
  
  return (
    <div
      className={cn(
        "group py-3 px-4 rounded-md transition-all cursor-pointer hover-elevate",
        "border border-transparent hover:border-border",
        isSelected && "ring-2 ring-primary bg-muted/50"
      )}
      onClick={onClick}
      data-testid={`bar-station-${name.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium truncate max-w-[200px]">{name}</span>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold tabular-nums">
            {formatNumber(value)}
          </span>
          <span className="text-xs text-muted-foreground">
            ({formatPercentage(percentage)})
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>
      <div className="relative h-6 bg-muted rounded overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 rounded transition-all duration-300 flex items-center justify-end pr-2"
          style={{
            width: `${Math.max(barWidth, 2)}%`,
            backgroundColor: color,
          }}
        >
          {barWidth > 15 && (
            <span className="text-xs font-medium text-white">
              {formatNumber(value)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
