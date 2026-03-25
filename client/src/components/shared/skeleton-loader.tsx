import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "animate-pulse bg-muted rounded",
        className
      )}
    />
  );
}

export function MetricCardSkeleton() {
  return (
    <Card className="p-6">
      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-4 w-20" />
      </div>
    </Card>
  );
}

export function ChartSkeleton() {
  return (
    <Card className="p-6">
      <Skeleton className="h-5 w-48 mb-6" />
      <div className="h-80 flex items-end gap-2 pt-8">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton 
            key={i} 
            className="flex-1" 
            style={{ height: `${30 + Math.random() * 60}%` }}
          />
        ))}
      </div>
    </Card>
  );
}

export function LossCategoryCardSkeleton() {
  return (
    <Card className="p-5">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-3 w-3 rounded-sm" />
          <Skeleton className="h-5 w-32" />
        </div>
        <div className="flex items-baseline gap-3">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-4 w-16 ml-auto" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
      </div>
    </Card>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 pb-2 border-b">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-4 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 py-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function TimelineSkeleton({ items = 5 }: { items?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: items }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 p-3 rounded-md border bg-muted/30">
          <Skeleton className="h-5 w-5 rounded" />
          <div className="flex-1 space-y-2">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-3 gap-6">
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>
      <ChartSkeleton />
      <div className="grid grid-cols-2 gap-6">
        <LossCategoryCardSkeleton />
        <LossCategoryCardSkeleton />
        <LossCategoryCardSkeleton />
        <LossCategoryCardSkeleton />
        <LossCategoryCardSkeleton />
        <LossCategoryCardSkeleton />
      </div>
    </div>
  );
}
