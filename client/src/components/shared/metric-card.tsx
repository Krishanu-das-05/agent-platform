import { Card } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn, formatNumber, formatPercentage } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: number;
  unit?: string;
  trend?: number;
  trendLabel?: string;
  variant?: "default" | "success" | "warning" | "destructive";
  size?: "default" | "large";
  onClick?: () => void;
}

export function MetricCard({
  label,
  value,
  unit = "",
  trend,
  trendLabel,
  variant = "default",
  size = "default",
  onClick,
}: MetricCardProps) {
  const isClickable = !!onClick;
  
  const variantStyles = {
    default: "",
    success: "border-success/20",
    warning: "border-warning/20",
    destructive: "border-destructive/20",
  };

  const valueSize = size === "large" ? "text-5xl" : "text-3xl";
  
  const getTrendIcon = () => {
    if (trend === undefined || trend === null) return null;
    if (trend > 0) return <TrendingUp className="h-4 w-4" />;
    if (trend < 0) return <TrendingDown className="h-4 w-4" />;
    return <Minus className="h-4 w-4" />;
  };

  const getTrendColor = () => {
    if (trend === undefined || trend === null) return "";
    if (trend > 0) return "text-success";
    if (trend < 0) return "text-destructive";
    return "text-muted-foreground";
  };

  return (
    <Card
      className={cn(
        "p-6 transition-all",
        variantStyles[variant],
        isClickable && "cursor-pointer hover-elevate"
      )}
      onClick={onClick}
      data-testid={`card-metric-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground font-medium uppercase tracking-wide">
          {label}
        </p>
        <div className="flex items-baseline gap-2">
          <span className={cn("font-semibold tabular-nums", valueSize)}>
            {formatNumber(value)}
          </span>
          {unit && (
            <span className="text-lg text-muted-foreground">{unit}</span>
          )}
        </div>
        {trend !== undefined && trend !== null && (
          <div className={cn("flex items-center gap-1 text-sm", getTrendColor())}>
            {getTrendIcon()}
            <span className="font-medium">{formatPercentage(Math.abs(trend))}</span>
            {trendLabel && (
              <span className="text-muted-foreground ml-1">{trendLabel}</span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
