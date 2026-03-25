import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  ChevronDown, ChevronRight, Loader2, CheckCircle2, AlertCircle,
  Clock, Database, Brain, ListTodo, Circle,
  ClipboardList, Info, Users,
} from "lucide-react";
import type {
  SubagentState, ActivityEntry, ReasoningEntry, ToolProgressItem, ResearchStep,
} from "@/lib/deep-agent-context";
import {
  useInvestigationTimeline,
  type TimelineNode,
} from "@/hooks/use-investigation-timeline";
import {
  useThinkingSteps,
  renderBoldMarkdown,
  formatRelativeTime,
  getToolDisplayName,
  AGENT_COLORS,
  AGENT_LABELS,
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

const PLAN_STATUS_ICON = {
  pending: Circle,
  in_progress: Loader2,
  complete: CheckCircle2,
};

const TOOL_STATUS_ICON = {
  executing: Loader2,
  complete: CheckCircle2,
  error: AlertCircle,
};

const ACTIVITY_TYPE_ICONS = {
  tool: Database,
  delegation: Users,
  result: CheckCircle2,
  error: AlertCircle,
  plan: ClipboardList,
  info: Info,
};

interface InvestigationTimelineProps {
  researchPlan: ResearchStep[];
  subagents: Map<string, SubagentState>;
  activityLog: ActivityEntry[];
  reasoningEntries: ReasoningEntry[];
  toolProgress: ToolProgressItem[];
  isStreaming: boolean;
}

export function InvestigationTimeline({
  researchPlan,
  subagents,
  activityLog,
  reasoningEntries,
  toolProgress,
  isStreaming,
}: InvestigationTimelineProps) {
  const timelineNodes = useInvestigationTimeline(
    researchPlan, subagents, activityLog, reasoningEntries, toolProgress,
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const [planCollapsed, setPlanCollapsed] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    userScrolledRef.current = !atBottom;
  }, []);

  useEffect(() => {
    if (isStreaming && !userScrolledRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [timelineNodes, isStreaming]);

  useEffect(() => {
    if (!isStreaming) {
      userScrolledRef.current = false;
    }
  }, [isStreaming]);

  const planNodes = timelineNodes.filter((n) => n.type === "plan-item");
  const completedPlanCount = planNodes.filter((n) => n.planStep?.status === "complete").length;

  const renderNode = (node: TimelineNode) => {
    switch (node.type) {
      case "phase-header":
        if (node.phaseLabel === "Planning") {
          return (
            <div key={node.id} className="rounded-md border border-border/50 bg-muted/20" data-testid="timeline-plan-phase">
              <button
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left"
                onClick={() => setPlanCollapsed(!planCollapsed)}
                data-testid="timeline-plan-toggle"
              >
                {planCollapsed ? (
                  <ChevronRight className="h-3 w-3 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                )}
                <ListTodo className="h-3 w-3 text-violet-400" />
                <span className="text-[11px] font-medium flex-1">Investigation Plan</span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {completedPlanCount}/{planNodes.length}
                </span>
              </button>
              {!planCollapsed && (
                <div className="px-3 pb-2 space-y-0.5">
                  {planNodes.map((pn) => {
                    const step = pn.planStep!;
                    const StepIcon = PLAN_STATUS_ICON[step.status];
                    return (
                      <div key={pn.id} className="flex items-start gap-2" data-testid={`timeline-plan-step-${step.index}`}>
                        <StepIcon
                          className={cn(
                            "h-3 w-3 mt-0.5 shrink-0",
                            step.status === "complete" ? "text-green-400" :
                            step.status === "in_progress" ? "text-amber-400 animate-spin" :
                            "text-muted-foreground/40"
                          )}
                        />
                        <span
                          className={cn(
                            "text-[11px] leading-relaxed",
                            step.status === "complete" ? "text-muted-foreground line-through" :
                            step.status === "in_progress" ? "text-foreground" :
                            "text-muted-foreground"
                          )}
                        >
                          {step.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }
        return (
          <div
            key={node.id}
            className="flex items-center gap-2 pt-1.5"
            data-testid={`timeline-phase-${node.phaseLabel?.toLowerCase()}`}
          >
            <div className="h-px flex-1 bg-border/40" />
            <span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60">
              {node.phaseLabel}
            </span>
            <div className="h-px flex-1 bg-border/40" />
          </div>
        );
      case "plan-item":
        return null;
      case "subagent-section":
        return <TimelineSubagentSection key={node.id} node={node} />;
      case "supervisor-reasoning":
        return <TimelineReasoningBubble key={node.id} entry={node.reasoning!} isSupervisor />;
      case "tool-step":
        return <TimelineToolStep key={node.id} item={node.toolItem!} standalone />;
      case "activity-entry":
        return <TimelineActivityEntry key={node.id} entry={node.activity!} />;
      default:
        return null;
    }
  };

  return (
    <div
      ref={scrollRef}
      className="max-h-[500px] overflow-y-auto space-y-1.5"
      onScroll={handleScroll}
      data-testid="investigation-timeline"
    >
      {timelineNodes.map(renderNode)}

      {isStreaming && (
        <div className="flex items-center gap-2 px-2 py-1">
          <Loader2 className="h-3 w-3 text-violet-400 animate-spin" />
          <span className="text-[10px] text-violet-400/70">Analyzing...</span>
        </div>
      )}
    </div>
  );
}

type SubagentInlineEvent =
  | { kind: "tool"; timestamp: number; tool: ToolProgressItem }
  | { kind: "activity"; timestamp: number; activity: ActivityEntry }
  | { kind: "reasoning"; timestamp: number; entry: ReasoningEntry };

function useSubagentEvents(
  activities: ActivityEntry[],
  agentTools: ToolProgressItem[],
  agentReasoning: ReasoningEntry[],
): SubagentInlineEvent[] {
  return useMemo(() => {
    const events: SubagentInlineEvent[] = [];
    const toolIds = new Set(agentTools.map((t) => t.id));

    agentTools.forEach((tool) => {
      events.push({ kind: "tool", timestamp: tool.timestamp, tool });
    });

    activities.forEach((act) => {
      if (!toolIds.has(act.id)) {
        events.push({ kind: "activity", timestamp: act.timestamp, activity: act });
      }
    });

    agentReasoning.forEach((entry) => {
      events.push({ kind: "reasoning", timestamp: entry.timestamp, entry });
    });

    events.sort((a, b) => a.timestamp - b.timestamp);
    return events;
  }, [activities, agentTools, agentReasoning]);
}

function getSubagentFindingSummary(agent: SubagentState): string | null {
  if (agent.status !== "complete" && agent.status !== "error") return null;
  const lastAssistantMsg = [...agent.messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.content.trim().length > 0);
  if (!lastAssistantMsg) return null;
  const text = lastAssistantMsg.content.trim().replace(/\n+/g, " ");
  return text.length > 120 ? text.slice(0, 117) + "..." : text;
}

function TimelineQueryGroup({ tools }: { tools: ToolProgressItem[] }) {
  const [expanded, setExpanded] = useState(false);

  const queryCount = tools.length;
  const totalRows = tools.reduce((sum, t) => sum + (t.rowCount ?? 0), 0);
  const isExecuting = tools.some((t) => t.status === "executing");
  const hasError = tools.some((t) => t.status === "error");

  const statusLabel = isExecuting
    ? "running"
    : hasError
      ? `${queryCount} queries · error`
      : `${queryCount} ${queryCount === 1 ? "query" : "queries"} · ${totalRows} row${totalRows !== 1 ? "s" : ""}`;

  const StatusIcon = isExecuting ? Loader2 : hasError ? AlertCircle : CheckCircle2;

  return (
    <div className="rounded bg-muted/20 px-1.5 py-1" data-testid="timeline-query-group">
      <button
        className="w-full flex items-center gap-1.5 text-[10px] text-left"
        onClick={() => setExpanded(!expanded)}
        data-testid="timeline-query-group-toggle"
      >
        <Database className="h-2.5 w-2.5 text-muted-foreground shrink-0" />
        {expanded ? (
          <ChevronDown className="h-2.5 w-2.5 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="h-2.5 w-2.5 text-muted-foreground shrink-0" />
        )}
        <span className="font-medium text-muted-foreground flex-1 truncate">{statusLabel}</span>
        <StatusIcon
          className={cn(
            "h-2.5 w-2.5 shrink-0",
            isExecuting && "text-amber-400 animate-spin",
            !isExecuting && !hasError && "text-green-400",
            hasError && "text-red-400"
          )}
        />
      </button>
      {expanded && (
        <div className="mt-1 space-y-0.5 pl-2 border-l border-border/20 ml-1">
          {tools.map((tool) => (
            <TimelineToolStep key={`tool-${tool.id}`} item={tool} />
          ))}
        </div>
      )}
    </div>
  );
}

function TimelineSubagentSection({ node }: { node: TimelineNode }) {
  const [expanded, setExpanded] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const agent = node.subagent!;
  const activities = node.subagentActivities || [];
  const agentReasoning = node.subagentReasoning || [];
  const agentTools = node.subagentTools || [];

  const style = STATUS_STYLES[agent.status];
  const Icon = style.icon;
  const baseLabel = AGENT_DISPLAY_LABELS[agent.name] || agent.name;
  const label = agent.invocation > 1 ? `${baseLabel} · ${ordinalSuffix(agent.invocation)} call` : baseLabel;

  const inlineEvents = useSubagentEvents(activities, agentTools, agentReasoning);
  const findingSummary = useMemo(() => getSubagentFindingSummary(agent), [agent]);

  const querySummary = useMemo(() => {
    if (agentTools.length === 0) return null;
    const totalRows = agentTools.reduce((sum, t) => sum + (t.rowCount ?? 0), 0);
    const isExecuting = agentTools.some((t) => t.status === "executing");
    const hasError = agentTools.some((t) => t.status === "error");
    return { queryCount: agentTools.length, totalRows, isExecuting, hasError };
  }, [agentTools]);

  useEffect(() => {
    if (agent.status !== "running") {
      setElapsed(Math.round((Date.now() - agent.startedAt) / 1000));
      return;
    }
    const interval = setInterval(() => {
      setElapsed(Math.round((Date.now() - agent.startedAt) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [agent.status, agent.startedAt]);

  const hasContent = inlineEvents.length > 0 || agent.description || findingSummary;

  const querySummaryLabel = querySummary
    ? querySummary.isExecuting
      ? "querying..."
      : `${querySummary.queryCount} ${querySummary.queryCount === 1 ? "query" : "queries"} · ${querySummary.totalRows}r`
    : null;

  return (
    <div
      className="rounded-md border border-border/40 bg-muted/10 overflow-hidden"
      data-testid={`timeline-subagent-${agent.name}-${agent.invocation}`}
    >
      <button
        className="w-full flex items-center gap-2 px-3 py-1.5 text-left"
        onClick={() => hasContent && setExpanded(!expanded)}
        data-testid={`timeline-subagent-toggle-${agent.name}-${agent.invocation}`}
      >
        {hasContent ? (
          expanded ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 text-muted-foreground" />
        ) : (
          <span className="w-3" />
        )}
        <Icon className={cn(
          "h-3 w-3",
          agent.status === "running" && "animate-spin",
          style.badge.split(" ").find((c) => c.startsWith("text-"))
        )} />
        <span className="text-[11px] font-medium flex-1">{label}</span>
        {querySummaryLabel && (
          <span className="text-[9px] text-muted-foreground/60 tabular-nums" data-testid={`timeline-subagent-queries-${agent.name}-${agent.invocation}`}>
            {querySummaryLabel}
          </span>
        )}
        <Badge variant="outline" className={cn("text-[9px] px-1.5 py-0", style.badge)} data-testid={`timeline-subagent-status-${agent.name}-${agent.invocation}`}>
          {agent.status}
        </Badge>
        <span className="text-[10px] text-muted-foreground tabular-nums">{elapsed}s</span>
      </button>

      {!expanded && findingSummary && (
        <p className="px-3 pb-1.5 text-[10px] text-green-400/70 truncate" data-testid={`timeline-subagent-finding-${agent.name}-${agent.invocation}`}>
          {findingSummary}
        </p>
      )}

      {expanded && hasContent && (
        <div className="px-3 pb-2 border-t border-border/20 space-y-0.5 mt-1">
          {agent.description && (
            <p className="text-[10px] text-muted-foreground italic mb-1">{agent.description.substring(0, 200)}</p>
          )}

          {(() => {
            const nonToolEvents = inlineEvents.filter((evt) => evt.kind !== "tool");
            return (
              <>
                {agentTools.length > 1 ? (
                  <TimelineQueryGroup tools={agentTools} />
                ) : (
                  agentTools.map((tool) => (
                    <TimelineToolStep key={`tool-${tool.id}`} item={tool} />
                  ))
                )}
                {nonToolEvents.map((evt) => {
                  switch (evt.kind) {
                    case "activity":
                      return <InlineActivityRow key={`act-${evt.activity.id}`} entry={evt.activity} />;
                    case "reasoning":
                      return <InlineReasoningRow key={`reason-${evt.entry.id}`} entry={evt.entry} />;
                    default:
                      return null;
                  }
                })}
              </>
            );
          })()}

          {findingSummary && (
            <div className="mt-1.5 pt-1.5 border-t border-green-400/10">
              <p className="text-[10px] text-green-400/80" data-testid={`timeline-subagent-finding-expanded-${agent.name}-${agent.invocation}`}>
                <CheckCircle2 className="h-2.5 w-2.5 inline mr-1 text-green-400" />
                {findingSummary}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InlineActivityRow({ entry }: { entry: ActivityEntry }) {
  const ActIcon = ACTIVITY_TYPE_ICONS[entry.type] || Info;
  const isError = entry.status === "error";
  const isDone = entry.status === "complete";

  return (
    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground bg-muted/20 rounded px-1.5 py-1">
      <ActIcon className={cn(
        "h-2.5 w-2.5 shrink-0",
        isError ? "text-red-400" : isDone ? "text-green-400" : "text-muted-foreground"
      )} />
      <span className="font-medium truncate flex-1">{entry.label}</span>
      {entry.detail && <span className="opacity-60 shrink-0">{entry.detail}</span>}
      <span className="shrink-0 text-[8px] text-muted-foreground/40 tabular-nums">
        {formatRelativeTime(entry.timestamp)}
      </span>
    </div>
  );
}

function InlineReasoningRow({ entry }: { entry: ReasoningEntry }) {
  const [expanded, setExpanded] = useState(false);
  const steps = useThinkingSteps([entry], 3);
  const summary = steps.length > 0 ? steps[0].title : entry.content.trim().slice(0, 80);

  return (
    <div className="flex items-start gap-1.5 text-[9px] bg-violet-500/5 rounded px-1.5 py-1">
      <Brain className="h-2.5 w-2.5 text-violet-400/50 mt-0.5 shrink-0" />
      <button
        className="flex-1 min-w-0 text-left text-muted-foreground/60 hover:text-muted-foreground/80 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? (
          <p className="whitespace-pre-wrap break-words leading-relaxed">
            <BoldText content={entry.content} />
          </p>
        ) : (
          <p className="truncate">{summary}</p>
        )}
      </button>
      <span className="shrink-0 text-[8px] text-muted-foreground/40 tabular-nums mt-0.5">
        {formatRelativeTime(entry.timestamp)}
      </span>
    </div>
  );
}

function TimelineToolStep({ item, standalone }: { item: ToolProgressItem; standalone?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = TOOL_STATUS_ICON[item.status];
  const displayName = getToolDisplayName(item.toolName || "SQL query");

  return (
    <div
      className={cn(
        "rounded",
        standalone ? "bg-muted/30 border border-border/30 px-2.5 py-1.5" : "bg-muted/20 px-1.5 py-1"
      )}
      data-testid={`timeline-tool-${item.id}`}
    >
      <div className="flex items-center gap-1.5 text-[10px]">
        <Database className="h-2.5 w-2.5 text-muted-foreground shrink-0" />
        <button
          className="font-medium text-muted-foreground truncate flex-1 text-left hover:text-foreground/80 transition-colors"
          onClick={() => item.query && setExpanded(!expanded)}
          data-testid={`timeline-tool-toggle-${item.id}`}
        >
          {displayName}
        </button>
        <Icon
          className={cn(
            "h-2.5 w-2.5 shrink-0",
            item.status === "executing" && "text-amber-400 animate-spin",
            item.status === "complete" && "text-green-400",
            item.status === "error" && "text-red-400"
          )}
        />
        {item.status === "complete" && item.rowCount != null && (
          <span className="text-[9px] text-muted-foreground tabular-nums shrink-0">{item.rowCount}r</span>
        )}
        {item.rowCount != null && item.rowCount >= 100 && (
          <span className="text-[8px] text-amber-400/60 shrink-0">truncated</span>
        )}
      </div>
      {expanded && item.query && (
        <pre className="mt-1 text-[9px] text-muted-foreground/60 bg-muted/30 rounded px-2 py-1 overflow-x-auto whitespace-pre-wrap break-words max-h-24">
          {item.query}
        </pre>
      )}
    </div>
  );
}

function TimelineReasoningBubble({ entry, isSupervisor }: { entry: ReasoningEntry; isSupervisor?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const steps = useThinkingSteps([entry], 5);
  const summary = steps.length > 0 ? steps[0].title : entry.content.trim().slice(0, 80);

  const badgeColor = isSupervisor
    ? "bg-violet-500/15 text-violet-400 border-violet-400/30"
    : entry.agent
      ? (AGENT_COLORS[entry.agent] || "bg-muted text-muted-foreground border-border")
      : "bg-violet-500/15 text-violet-400 border-violet-400/30";
  const badgeLabel = isSupervisor
    ? "Supervisor"
    : entry.agent
      ? (AGENT_LABELS[entry.agent] || entry.agent)
      : "Supervisor";

  return (
    <div
      className="flex items-start gap-2 px-2 py-1 rounded-md bg-violet-500/5 border border-violet-400/10"
      data-testid={`timeline-reasoning-${entry.id}`}
    >
      <Brain className="h-3 w-3 text-violet-400/60 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className={cn("px-1 py-0 rounded text-[8px] border", badgeColor)}>
            {badgeLabel}
          </span>
          <span className="text-[8px] text-muted-foreground/40 tabular-nums">
            {formatRelativeTime(entry.timestamp)}
          </span>
        </div>
        <button
          className="text-[10px] text-muted-foreground/70 text-left w-full hover:text-muted-foreground transition-colors"
          onClick={() => setExpanded(!expanded)}
          data-testid={`timeline-reasoning-expand-${entry.id}`}
        >
          {expanded ? (
            <p className="whitespace-pre-wrap break-words leading-relaxed">
              <BoldText content={entry.content} />
            </p>
          ) : (
            <p className="truncate">{summary}</p>
          )}
        </button>
      </div>
    </div>
  );
}

function TimelineActivityEntry({ entry }: { entry: ActivityEntry }) {
  const Icon = ACTIVITY_TYPE_ICONS[entry.type] || Info;
  const isError = entry.status === "error";
  const isDone = entry.status === "complete";

  return (
    <div
      className="flex items-start gap-1.5 px-2 py-1 text-[10px] rounded-md bg-muted/20 border border-border/20"
      data-testid={`timeline-activity-${entry.id}`}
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
}

function BoldText({ content }: { content: string }) {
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
