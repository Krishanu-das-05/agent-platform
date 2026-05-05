import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/shared/skeleton-loader";
import {
  Wrench, Package, AlertTriangle, Clock, Gauge, Loader2, AlertCircle, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ScorecardResult {
  headline: { value: string; label: string };
  status: "good" | "warning" | "critical";
  subMetric?: string;
  columnHeaders?: string[];
  rows?: { label: string; columns: string[] }[];
  tags?: string[];
}

interface PrecomputedInfo {
  available: boolean;
  computedAt: string;
  threadId: string;
}

interface ScorecardData {
  id: string;
  title: string;
  dataProduct: string;
  icon: string;
  result: ScorecardResult;
  question: string;
  skillId?: string;
  precomputed?: PrecomputedInfo;
}

const STATUS_STYLES = {
  good: "border-l-green-500 hover:border-l-green-400",
  warning: "border-l-amber-500 hover:border-l-amber-400",
  critical: "border-l-red-500 hover:border-l-red-400",
};

const STATUS_TEXT = {
  good: "text-green-400",
  warning: "text-amber-400",
  critical: "text-red-400",
};

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  wrench: Wrench,
  package: Package,
  "alert-triangle": AlertTriangle,
  clock: Clock,
  gauge: Gauge,
};

const ROW_HEADERS: Record<string, string[]> = {
  screws: ["Today", "Yesterday", "5-Day"],
  downtime: ["Duration", "Events"],
  orders: ["Count"],
  faults: ["Count"],
  kpi: ["Actual", "Plan", "Delta"],
};

function ScorecardCard({ scorecard, onClick }: { scorecard: ScorecardData; onClick: () => void }) {
  const { result, title, icon, dataProduct } = scorecard;
  const Icon = ICON_MAP[icon] || Gauge;
  const headers = result.columnHeaders || ROW_HEADERS[dataProduct] || [];

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left rounded-md border border-border/50 border-l-4 p-3 transition-colors hover:bg-muted/50",
        STATUS_STYLES[result.status]
      )}
      data-testid={`scorecard-${scorecard.id}`}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider flex-1">{title}</span>
        {scorecard.precomputed?.available && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-400 text-[9px] font-medium">
            <Zap className="h-2.5 w-2.5" />
            Ready
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-2 mb-1">
        <span className={cn("text-xl font-bold", STATUS_TEXT[result.status])}>
          {result.headline.value}
        </span>
        <span className="text-[10px] text-muted-foreground">{result.headline.label}</span>
      </div>

      {result.subMetric && (
        <p className="text-[10px] text-muted-foreground mb-2">{result.subMetric}</p>
      )}

      {result.rows && result.rows.length > 0 && (
        <div className="mt-2 space-y-0.5">
          {headers.length > 0 && (
            <div className="flex items-center gap-1 mb-1">
              <span className="flex-1" />
              {headers.map((h) => (
                <span key={h} className="w-16 text-[9px] text-muted-foreground/60 text-right font-medium">{h}</span>
              ))}
            </div>
          )}
          {result.rows.map((row, i) => (
            <div key={i} className="flex items-center gap-1">
              <span className="flex-1 text-[10px] text-muted-foreground truncate">{row.label}</span>
              {row.columns.map((col, j) => (
                <span key={j} className="w-16 text-[10px] text-foreground/80 text-right tabular-nums">{col}</span>
              ))}
            </div>
          ))}
        </div>
      )}

      {result.tags && result.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {result.tags.map((tag) => (
            <Badge key={tag} variant="outline" className="text-[9px] px-1.5 py-0 h-4 bg-muted/30">
              {tag}
            </Badge>
          ))}
        </div>
      )}
    </button>
  );
}

function ScorecardSkeleton() {
  return (
    <div className="rounded-md border border-border/50 border-l-4 border-l-muted p-3 space-y-2">
      <div className="flex items-center gap-2">
        <Skeleton className="h-3.5 w-3.5 rounded" />
        <Skeleton className="h-3 w-28" />
      </div>
      <Skeleton className="h-6 w-20" />
      <Skeleton className="h-3 w-24" />
      <div className="space-y-1 pt-1">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  );
}

export function ScorecardGrid({ onSelect }: { onSelect: (question: string, scorecardId?: string, precomputed?: PrecomputedInfo) => void }) {
  const { data, isLoading, error } = useQuery<{ scorecards: ScorecardData[] }>({
    queryKey: ["/api/deep-agent/scorecards"],
    queryFn: async () => {
      const res = await fetch("/api/deep-agent/scorecards");
      if (!res.ok) throw new Error("Failed to fetch scorecards");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col h-full px-4 py-3 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Loader2 className="h-4 w-4 text-violet-400 animate-spin" />
          <span className="text-xs text-muted-foreground">Loading scorecards...</span>
        </div>
        <ScorecardSkeleton />
        <ScorecardSkeleton />
        <ScorecardSkeleton />
      </div>
    );
  }

  if (error || !data?.scorecards?.length) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-4">
        {error ? (
          <>
            <AlertCircle className="h-5 w-5 text-destructive mb-2" />
            <p className="text-xs text-muted-foreground">Failed to load scorecards</p>
          </>
        ) : (
          <>
            <Gauge className="h-6 w-6 text-muted-foreground/40 mb-2" />
            <p className="text-xs text-muted-foreground">No scorecard data available</p>
          </>
        )}
        <p className="text-[11px] text-muted-foreground mt-3">Ask a question below to start an investigation.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full px-4 py-3 space-y-2 overflow-y-auto">
      <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider mb-1">
        Data Product Scorecards
      </p>
      {data.scorecards.map((scorecard) => (
        <ScorecardCard
          key={scorecard.id}
          scorecard={scorecard}
          onClick={() => onSelect(scorecard.question, scorecard.id, scorecard.precomputed)}
        />
      ))}
      <p className="text-[10px] text-muted-foreground text-center pt-2">
        Click a scorecard to start a deep investigation
      </p>
    </div>
  );
}
