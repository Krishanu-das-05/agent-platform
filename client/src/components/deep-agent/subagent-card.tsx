import { useState, useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronRight, Loader2, CheckCircle2, AlertCircle, Clock, Database, Brain, Eye, EyeOff, AlertTriangle } from "lucide-react";
import type { SubagentState, ActivityEntry, ReasoningEntry } from "@/lib/deep-agent-context";
import {
  useThinkingSteps,
  renderBoldMarkdown,
  formatRelativeTime,
  AGENT_COLORS,
  AGENT_LABELS as AGENT_SHORT_LABELS,
  ordinalSuffix,
} from "@/lib/reasoning-utils";

const STATUS_STYLES = {
  pending: { badge: "bg-blue-500/10 text-blue-400 border-blue-400/30", icon: Clock },
  running: { badge: "bg-amber-500/10 text-amber-400 border-amber-400/30", icon: Loader2 },
  complete: { badge: "bg-green-500/10 text-green-400 border-green-400/30", icon: CheckCircle2 },
  error: { badge: "bg-red-500/10 text-red-400 border-red-400/30", icon: AlertCircle },
};

const AGENT_DISPLAY_LABELS: Record<string, string> = {
  kpi_analyst: "KPI Analyst",
  downtime_analyst: "Downtime Analyst",
  screwing_agent: "Screwing Agent",
  "general-purpose": "General Agent",
};

interface SubagentCardProps {
  agent: SubagentState;
  activities?: ActivityEntry[];
  reasoningEntries?: ReasoningEntry[];
}

export function SubagentCard({ agent, activities = [], reasoningEntries = [] }: SubagentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [showFullReasoning, setShowFullReasoning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const style = STATUS_STYLES[agent.status];
  const Icon = style.icon;
  const baseLabel = AGENT_DISPLAY_LABELS[agent.name] || agent.name;
  const label = agent.invocation > 1 ? `${baseLabel} · ${ordinalSuffix(agent.invocation)} call` : baseLabel;

  useEffect(() => {
    if (agent.status !== "running") return;
    const interval = setInterval(() => {
      setElapsed(Math.round((Date.now() - agent.startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [agent.status, agent.startedAt]);

  useEffect(() => {
    if (agent.status !== "running") {
      setElapsed(Math.round((Date.now() - agent.startedAt) / 1000));
    }
  }, [agent.status, agent.startedAt]);

  const compositeKey = `${agent.name}:${agent.invocation}`;
  const agentActivities = activities.filter((a) => a.subagentKey === compositeKey && a.type === "tool");
  const agentReasoning = reasoningEntries.filter((e) => e.subagentKey === compositeKey && !e.isSeparator);
  const fallbackReasoning = useMemo(() => {
    if (agentReasoning.length > 0) return [];
    return agent.messages
      .filter((m) => m.role === "assistant" && m.content)
      .map((m, i) => ({
        id: `fallback-${compositeKey}-${i}`,
        content: m.content,
        timestamp: agent.startedAt + i * 1000,
        agent: agent.name,
        subagentKey: compositeKey,
      }));
  }, [agentReasoning.length, agent.messages, compositeKey, agent.name, agent.startedAt]);

  const hasReasoning = agentReasoning.length > 0 || fallbackReasoning.length > 0;
  const displayReasoning = agentReasoning.length > 0 ? agentReasoning : fallbackReasoning;
  const thinkingSteps = useThinkingSteps(displayReasoning, 20);
  const hasDetails = agentActivities.length > 0 || agent.description || hasReasoning;

  return (
    <Card className="border-border/50" data-testid={`subagent-card-${agent.name}-${agent.invocation}`}>
      <button
        className="w-full flex items-center gap-2 p-2 text-left"
        onClick={() => hasDetails && setExpanded(!expanded)}
        data-testid={`subagent-toggle-${agent.name}-${agent.invocation}`}
      >
        {hasDetails ? (
          expanded ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 text-muted-foreground" />
        ) : (
          <span className="w-3" />
        )}
        <Icon className={cn("h-3.5 w-3.5", agent.status === "running" && "animate-spin", style.badge.split(" ").find(c => c.startsWith("text-")))} />
        <span className="text-xs font-medium flex-1">{label}</span>
        {agent.slow && agent.status === "running" && (
          <span className="flex items-center gap-1 text-[10px] text-amber-400" data-testid={`subagent-slow-indicator-${agent.name}-${agent.invocation}`}>
            <AlertTriangle className="h-2.5 w-2.5" />
            <span>Taking longer than usual</span>
          </span>
        )}
        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", style.badge)} data-testid={`subagent-status-${agent.name}-${agent.invocation}`}>
          {agent.status}
        </Badge>
        <span className="text-[10px] text-muted-foreground tabular-nums">{elapsed}s</span>
      </button>
      {expanded && hasDetails && (
        <div className="px-3 pb-2 border-t border-border/30">
          {agent.description && (
            <p className="text-[10px] text-muted-foreground mt-1.5 italic">{agent.description.substring(0, 200)}</p>
          )}
          {agentActivities.length > 0 && (
            <div className="mt-1.5 space-y-1">
              {agentActivities.slice(-5).map((act) => (
                <div key={act.id} className="flex items-center gap-1.5 text-[10px] text-muted-foreground bg-muted/30 rounded p-1.5">
                  <Database className={cn(
                    "h-2.5 w-2.5 shrink-0",
                    act.status === "error" ? "text-red-400" : act.status === "complete" ? "text-green-400" : "text-muted-foreground"
                  )} />
                  <span className="font-medium truncate flex-1">{act.label}</span>
                  {act.detail && <span className="opacity-60 shrink-0">{act.detail}</span>}
                </div>
              ))}
            </div>
          )}
          {hasReasoning && (
            <div className="mt-2">
              <div className="flex items-center justify-between">
                <button
                  className="flex items-center gap-1.5 text-[10px] text-violet-400/70 hover:text-violet-400"
                  onClick={(e) => { e.stopPropagation(); setReasoningOpen(!reasoningOpen); }}
                  data-testid={`subagent-reasoning-toggle-${agent.name}-${agent.invocation}`}
                >
                  {reasoningOpen ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
                  <Brain className="h-2.5 w-2.5" />
                  <span>Reasoning</span>
                </button>
                {reasoningOpen && (
                  <button
                    className="flex items-center gap-1 text-[8px] text-violet-400/50 hover:text-violet-400 transition-colors"
                    onClick={(e) => { e.stopPropagation(); setShowFullReasoning(!showFullReasoning); }}
                    data-testid={`subagent-reasoning-mode-${agent.name}-${agent.invocation}`}
                  >
                    {showFullReasoning ? (
                      <>
                        <EyeOff className="h-2 w-2" />
                        <span>Summary</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-2 w-2" />
                        <span>Full text</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              {reasoningOpen && (
                <div className="mt-1 max-h-32 overflow-y-auto pl-4 border-l border-violet-400/20">
                  {showFullReasoning ? (
                    <div className="space-y-1">
                      {displayReasoning.map((entry) => (
                        <p key={entry.id} className="text-[9px] leading-relaxed text-muted-foreground/60 whitespace-pre-wrap break-words">
                          <SubagentBoldText content={entry.content} />
                        </p>
                      ))}
                    </div>
                  ) : thinkingSteps.length > 0 ? (
                    <div className="space-y-0.5">
                      {thinkingSteps.map((step, idx) => (
                        <div
                          key={step.id}
                          className="flex items-center gap-1.5 py-0.5 text-[9px]"
                          data-testid={`subagent-thinking-step-${idx}`}
                        >
                          <span className="text-violet-400/50">→</span>
                          <span className="flex-1 text-muted-foreground/70 truncate">{step.title}</span>
                          <span className="shrink-0 text-[8px] text-muted-foreground/40 tabular-nums">
                            {formatRelativeTime(step.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[9px] text-muted-foreground/40 italic py-1">Waiting for steps...</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function SubagentBoldText({ content }: { content: string }) {
  const parts = useMemo(() => renderBoldMarkdown(content), [content]);
  return (
    <>
      {parts.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : (
          <strong key={i} className="text-violet-300/80 font-semibold">{part.text}</strong>
        )
      )}
    </>
  );
}
