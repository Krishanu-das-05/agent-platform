import { cn } from "@/lib/utils";
import { Clock, Play, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CheckpointOffer } from "@/lib/deep-agent-context";

function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  if (remaining === 0) return `${minutes} minute${minutes > 1 ? "s" : ""}`;
  return `${minutes}m ${remaining}s`;
}

const AGENT_LABELS: Record<string, string> = {
  kpi_analyst: "KPI Analyst",
  downtime_analyst: "Downtime Analyst",
  screwing_agent: "Screwing Agent",
  "general-purpose": "General Agent",
};

interface CheckpointOfferBannerProps {
  offer: CheckpointOffer;
  onContinue: () => void;
  onShowPartial: () => void;
}

export function CheckpointOfferBanner({ offer, onContinue, onShowPartial }: CheckpointOfferBannerProps) {
  const completedCount = offer.completedSubagents.length;
  const pendingCount = offer.pendingSubagents.length;
  const total = completedCount + pendingCount;

  return (
    <div
      className={cn(
        "mx-0 rounded-none border-t border-amber-500/30 bg-amber-500/5 p-3",
        "animate-in fade-in slide-in-from-bottom-2 duration-300",
        "transition-all ease-in-out"
      )}
      data-testid="checkpoint-offer-banner"
    >
      <div className="flex items-start gap-2.5">
        <Clock className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-foreground">
            Investigation is taking a while.
            {total > 0 && (
              <span className="text-muted-foreground">
                {" "}{completedCount} of {total} analyst{total > 1 ? "s" : ""} complete.
              </span>
            )}
          </p>

          {completedCount > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              Done: {offer.completedSubagents.map(s => AGENT_LABELS[s] || s).join(", ")}
            </p>
          )}

          {offer.pendingSubagents.length > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Still running: {offer.pendingSubagents.map(s => AGENT_LABELS[s] || s).join(", ")}
            </p>
          )}

          <p className="text-xs text-muted-foreground mt-0.5">
            Elapsed: {formatElapsed(offer.elapsed)}
          </p>

          <div className="flex gap-2 mt-2.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs border-amber-500/30 hover:bg-amber-500/10"
              onClick={onContinue}
              data-testid="checkpoint-continue-btn"
            >
              <Play className="h-3 w-3 mr-1" />
              Keep investigating
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs border-blue-500/30 hover:bg-blue-500/10 text-blue-400"
              onClick={onShowPartial}
              data-testid="checkpoint-show-partial-btn"
            >
              <Eye className="h-3 w-3 mr-1" />
              Show what you have
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PartialResultsBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-full px-2 py-0.5"
      data-testid="partial-results-badge"
    >
      <Clock className="h-2.5 w-2.5" />
      Partial results — some analysis was interrupted
    </span>
  );
}
