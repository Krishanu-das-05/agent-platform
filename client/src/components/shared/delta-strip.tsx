import { cn } from "@/lib/utils";
import { useVariance, type MetricMode } from "@/lib/variance-context";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface DeltaCategory {
  id: string;
  label: string;
  shortLabel: string;
  delta: number;
  colorClass: string;
}

interface DeltaStripProps {
  categories: DeltaCategory[];
  className?: string;
}

export function DeltaStrip({ 
  categories,
  className 
}: DeltaStripProps) {
  const { metricMode } = useVariance();
  
  const total = categories.reduce((sum, c) => sum + c.delta, 0);
  const maxAbs = Math.max(...categories.map(c => Math.abs(c.delta)), 1);
  
  const getUnit = (mode: MetricMode) => {
    switch (mode) {
      case "cars": return "cars";
      case "minutes": return "min";
      case "occurrences": return "stops";
    }
  };
  
  const unit = getUnit(metricMode);
  
  if (categories.length === 0) {
    return (
      <div className={cn("flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg border border-border/50", className)}>
        <span className="text-xs text-muted-foreground">No loss breakdown data available</span>
      </div>
    );
  }
  
  return (
    <div className={cn("flex items-center gap-2 px-3 py-2 bg-muted/30 dark:bg-muted/20 rounded-lg border border-border/50", className)}>
      <div className="flex items-center gap-1.5 shrink-0">
        {total < 0 ? (
          <TrendingDown className="h-4 w-4 text-destructive" />
        ) : total > 0 ? (
          <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Minus className="h-4 w-4 text-muted-foreground" />
        )}
        <span className={cn(
          "text-sm font-semibold tabular-nums",
          total < 0 ? "text-destructive" : total > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
        )}>
          {total > 0 ? "+" : ""}{total} {unit}
        </span>
      </div>
      
      <div className="h-4 w-px bg-border" />
      
      <div className="flex items-center gap-0.5 flex-1 h-5 bg-background/50 dark:bg-background/30 rounded overflow-hidden">
        {categories.map((cat) => {
          const width = maxAbs > 0 ? (Math.abs(cat.delta) / maxAbs) * 100 : 0;
          if (width < 1) return null;
          
          return (
            <Tooltip key={cat.id}>
              <TooltipTrigger asChild>
                <div 
                  className={cn(
                    "h-full transition-all cursor-pointer hover:opacity-80",
                    cat.colorClass
                  )}
                  style={{ width: `${width}%`, minWidth: width > 0 ? "8px" : "0" }}
                  data-testid={`delta-bar-${cat.id}`}
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <div className="font-medium">{cat.label}</div>
                <div className="text-muted-foreground">
                  {cat.delta > 0 ? "+" : ""}{cat.delta} {unit}
                </div>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {categories.slice(0, 4).map((cat) => (
          <div key={cat.id} className="flex items-center gap-1 text-[10px]" data-testid={`delta-legend-${cat.id}`}>
            <div className={cn("w-2 h-2 rounded-full", cat.colorClass)} />
            <span className="text-muted-foreground">{cat.shortLabel}</span>
            <span className={cn(
              "font-medium tabular-nums",
              cat.delta < 0 ? "text-destructive" : cat.delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
            )}>
              {cat.delta > 0 ? "+" : ""}{cat.delta}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
