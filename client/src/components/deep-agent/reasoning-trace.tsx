import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import {
  Brain, ChevronDown, ChevronRight, Database, Users, CheckCircle2,
  AlertCircle, ClipboardList, Info, Eye, EyeOff,
} from "lucide-react";
import type { ActivityEntry, ReasoningEntry } from "@/lib/deep-agent-context";
import {
  useThinkingSteps,
  renderBoldMarkdown,
  formatRelativeTime,
  AGENT_COLORS,
  AGENT_LABELS,
} from "@/lib/reasoning-utils";

interface ReasoningTraceProps {
  reasoningEntries: ReasoningEntry[];
  activityLog: ActivityEntry[];
  isStreaming: boolean;
}

const TYPE_ICONS = {
  tool: Database,
  delegation: Users,
  result: CheckCircle2,
  error: AlertCircle,
  plan: ClipboardList,
  info: Info,
};

const MAX_VISIBLE_ACTIVITY = 8;
const MAX_SUMMARY_STEPS = 20;

export function ReasoningTrace({ reasoningEntries, activityLog, isStreaming }: ReasoningTraceProps) {
  const [reasoningOpen, setReasoningOpen] = useState(true);
  const [showFullReasoning, setShowFullReasoning] = useState(false);
  const [activityOpen, setActivityOpen] = useState(true);
  const reasoningRef = useRef<HTMLDivElement>(null);
  const activityRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);

  const hasReasoning = reasoningEntries.filter(e => !e.isSeparator).length > 0;
  const hasActivity = activityLog.length > 0;
  const thinkingSteps = useThinkingSteps(reasoningEntries, showFullReasoning ? undefined : MAX_SUMMARY_STEPS);

  const visibleActivity = useMemo(() => {
    if (activityLog.length <= MAX_VISIBLE_ACTIVITY) return activityLog;
    return activityLog.slice(-MAX_VISIBLE_ACTIVITY);
  }, [activityLog]);

  const handleReasoningScroll = useCallback(() => {
    const el = reasoningRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    userScrolledUpRef.current = !atBottom;
  }, []);

  useEffect(() => {
    if (reasoningOpen && !showFullReasoning && reasoningRef.current && !userScrolledUpRef.current) {
      reasoningRef.current.scrollTop = reasoningRef.current.scrollHeight;
    }
  }, [reasoningEntries, reasoningOpen, showFullReasoning]);

  useEffect(() => {
    if (activityOpen && activityRef.current) {
      activityRef.current.scrollTop = activityRef.current.scrollHeight;
    }
  }, [activityLog.length, activityOpen]);

  useEffect(() => {
    if (!isStreaming) {
      userScrolledUpRef.current = false;
    }
  }, [isStreaming]);

  if (!hasReasoning && !hasActivity && !isStreaming) return null;

  return (
    <div className="space-y-1.5" data-testid="reasoning-trace">
      {hasActivity && (
        <div className="rounded-md border border-border/40 bg-muted/10">
          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left"
            onClick={() => setActivityOpen(!activityOpen)}
            data-testid="activity-log-toggle"
          >
            {activityOpen ? (
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3 w-3 text-muted-foreground" />
            )}
            <ClipboardList className="h-3 w-3 text-muted-foreground" />
            <span className="text-[11px] font-medium text-muted-foreground flex-1">
              Activity
            </span>
            {activityLog.length > MAX_VISIBLE_ACTIVITY && (
              <span className="text-[9px] text-muted-foreground/50">
                {activityLog.length} total
              </span>
            )}
          </button>
          {activityOpen && (
            <div ref={activityRef} className="px-3 pb-2 max-h-48 overflow-y-auto space-y-1">
              {visibleActivity.map((entry) => {
                const Icon = TYPE_ICONS[entry.type] || Info;
                const isError = entry.status === "error";
                const isDone = entry.status === "complete";
                return (
                  <div
                    key={entry.id}
                    className="flex items-start gap-1.5 text-[10px]"
                    data-testid={`activity-entry-${entry.id}`}
                  >
                    <Icon
                      className={cn(
                        "h-3 w-3 shrink-0 mt-0.5",
                        isError ? "text-red-400" : isDone ? "text-green-400" : "text-muted-foreground"
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <span className={cn(
                        "font-medium",
                        isError ? "text-red-400" : "text-foreground/80"
                      )}>
                        {entry.label}
                      </span>
                      {entry.detail && (
                        <span className="text-muted-foreground ml-1">{entry.detail}</span>
                      )}
                    </div>
                    {entry.agent && (
                      <span className={cn(
                        "shrink-0 px-1 py-0 rounded text-[9px] border",
                        AGENT_COLORS[entry.agent] || "bg-muted text-muted-foreground border-border"
                      )}>
                        {AGENT_LABELS[entry.agent] || entry.agent}
                      </span>
                    )}
                    <span className="shrink-0 text-muted-foreground/50 tabular-nums">
                      {formatRelativeTime(entry.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {hasReasoning && (
        <div className="rounded-md border border-violet-400/20 bg-violet-500/5">
          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left"
            onClick={() => setReasoningOpen(!reasoningOpen)}
            data-testid="reasoning-toggle"
          >
            {reasoningOpen ? (
              <ChevronDown className="h-3 w-3 text-violet-400" />
            ) : (
              <ChevronRight className="h-3 w-3 text-violet-400" />
            )}
            <Brain className="h-3 w-3 text-violet-400" />
            <span className="text-[11px] font-medium text-violet-300 flex-1">
              Reasoning
            </span>
            {isStreaming && (
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
            )}
          </button>
          {reasoningOpen && (
            <div className="px-3 pb-2">
              <div className="flex items-center justify-end mb-1.5">
                <button
                  className="flex items-center gap-1 text-[9px] text-violet-400/60 hover:text-violet-400 transition-colors"
                  onClick={() => setShowFullReasoning(!showFullReasoning)}
                  data-testid="reasoning-mode-toggle"
                >
                  {showFullReasoning ? (
                    <>
                      <EyeOff className="h-2.5 w-2.5" />
                      <span>Show summary</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-2.5 w-2.5" />
                      <span>Show full reasoning</span>
                    </>
                  )}
                </button>
              </div>

              {showFullReasoning ? (
                <div
                  ref={reasoningRef}
                  className="max-h-64 overflow-y-auto space-y-2"
                  onScroll={handleReasoningScroll}
                >
                  {reasoningEntries.map((entry, idx) => {
                    if (entry.isSeparator) {
                      return (
                        <div key={entry.id} className="flex items-center gap-2 py-1">
                          <div className="flex-1 h-px bg-violet-400/20" />
                          <span className="text-[9px] text-violet-400/50 uppercase tracking-wider">New query</span>
                          <div className="flex-1 h-px bg-violet-400/20" />
                        </div>
                      );
                    }

                    const prevEntry = idx > 0 ? reasoningEntries[idx - 1] : null;
                    const showBadge = !prevEntry || prevEntry.isSeparator || prevEntry.agent !== entry.agent;
                    const agentKey = entry.agent || "_supervisor";
                    const badgeColor = entry.agent ? (AGENT_COLORS[entry.agent] || "bg-muted text-muted-foreground border-border") : "bg-violet-500/15 text-violet-400 border-violet-400/30";
                    const badgeLabel = entry.agent ? (AGENT_LABELS[entry.agent] || entry.agent) : "Supervisor";

                    return (
                      <div key={entry.id} data-testid={`reasoning-entry-${agentKey}`}>
                        {showBadge && (
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className={cn("px-1 py-0 rounded text-[9px] border", badgeColor)}>
                              {badgeLabel}
                            </span>
                            <span className="text-[9px] text-muted-foreground/40 tabular-nums">
                              {formatRelativeTime(entry.timestamp)}
                            </span>
                          </div>
                        )}
                        <p className="text-[10px] leading-relaxed text-muted-foreground/70 whitespace-pre-wrap break-words">
                          <RenderBoldText content={entry.content} />
                        </p>
                      </div>
                    );
                  })}
                  {isStreaming && (
                    <span className="inline-block w-1 h-3 bg-violet-400/60 animate-pulse ml-0.5 align-text-bottom" />
                  )}
                </div>
              ) : (
                <div
                  ref={reasoningRef}
                  className="max-h-48 overflow-y-auto"
                >
                  {thinkingSteps.length > 0 ? (
                    <div className="space-y-0.5">
                      {thinkingSteps.map((step, idx) => {
                        const agentKey = step.agent || "_supervisor";
                        const badgeColor = step.agent
                          ? (AGENT_COLORS[step.agent] || "bg-muted text-muted-foreground border-border")
                          : "bg-violet-500/15 text-violet-400 border-violet-400/30";
                        const badgeLabel = step.agent
                          ? (AGENT_LABELS[step.agent] || step.agent)
                          : "Sup";

                        return (
                          <div
                            key={step.id}
                            className="flex items-center gap-1.5 py-0.5 text-[10px]"
                            data-testid={`thinking-step-${idx}`}
                          >
                            <span className={cn("shrink-0 px-1 py-0 rounded text-[8px] border", badgeColor)}>
                              {badgeLabel}
                            </span>
                            <span className="flex-1 text-muted-foreground/80 truncate">
                              {step.title}
                            </span>
                            <span className="shrink-0 text-[9px] text-muted-foreground/40 tabular-nums">
                              {formatRelativeTime(step.timestamp)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[10px] text-muted-foreground/50 italic">
                      Waiting for reasoning steps...
                    </p>
                  )}
                  {isStreaming && (
                    <span className="inline-block w-1 h-3 bg-violet-400/60 animate-pulse ml-0.5 mt-1 align-text-bottom" />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RenderBoldText({ content }: { content: string }) {
  const parts = useMemo(() => renderBoldMarkdown(content), [content]);
  return (
    <>
      {parts.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : (
          <strong key={i} className="text-violet-300/90 font-semibold">{part.text}</strong>
        )
      )}
    </>
  );
}
