import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Wrench, Settings, Pause, Gauge, AlertTriangle, PlayCircle, type LucideIcon } from "lucide-react";
import { getCurrentLocale } from "@/i18n";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat(getCurrentLocale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatPercentage(value: number, decimals = 1): string {
  return `${formatNumber(value, decimals)}%`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString(getCurrentLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleTimeString(getCurrentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleString(getCurrentLocale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}


export function getTrendColor(value: number): string {
  if (value > 0) return "text-success";
  if (value < 0) return "text-destructive";
  return "text-muted-foreground";
}

export function getTrendIcon(value: number): "up" | "down" | "neutral" {
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "neutral";
}

export const OEE_CATEGORY_CONFIG: Record<string, {
  name: string;
  description: string;
  color: string;
  bgClass: string;
  textClass: string;
  icon: LucideIcon;
}> = {
  equipmentFailures: {
    name: "Equipment Failures",
    description: "Breakdowns and equipment-related stops",
    color: "hsl(0, 72%, 51%)",
    bgClass: "bg-chart-4",
    textClass: "text-chart-4",
    icon: Wrench,
  },
  setupAdjustments: {
    name: "Setup & Adjustments",
    description: "Changeovers, setup time, and adjustments",
    color: "hsl(47, 100%, 48%)",
    bgClass: "bg-chart-3",
    textClass: "text-chart-3",
    icon: Settings,
  },
  minorStops: {
    name: "Minor Stops",
    description: "Short interruptions and idling",
    color: "hsl(210, 100%, 42%)",
    bgClass: "bg-chart-1",
    textClass: "text-chart-1",
    icon: Pause,
  },
  reducedSpeed: {
    name: "Reduced Speed",
    description: "Slow cycles and reduced operating speed",
    color: "hsl(282, 68%, 47%)",
    bgClass: "bg-chart-5",
    textClass: "text-chart-5",
    icon: Gauge,
  },
  processDefects: {
    name: "Process Defects",
    description: "Quality losses and defects during production",
    color: "hsl(171, 100%, 35%)",
    bgClass: "bg-chart-2",
    textClass: "text-chart-2",
    icon: AlertTriangle,
  },
  startupRejects: {
    name: "Startup Rejects",
    description: "Reduced yield during warm-up and early production",
    color: "hsl(210, 70%, 55%)",
    bgClass: "bg-chart-6",
    textClass: "text-chart-6",
    icon: PlayCircle,
  },
};
