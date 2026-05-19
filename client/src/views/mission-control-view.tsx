import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Virtuoso } from "react-virtuoso";
import { Activity, Zap, Brain, Wrench, AlertTriangle, CheckCircle, XCircle, Radio, Shield, Eye, Play, BarChart3, Clock, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface NerveStatus {
  active: boolean;
  triggerCount: number;
  lastThresholdEvalAt: string | null;
  lastScheduleEvalAt: string | null;
  recentFires: TriggerFire[];
}

interface TriggerFire {
  id: string;
  trigger_id: string;
  trigger_name: string;
  fired_at: string;
  metric_value: number | null;
  task_id: string | null;
  status: string;
}

interface ActiveTask {
  id: string;
  task_type: string;
  objective: string;
  status: string;
  started_at: string;
  iteration: number;
  confidence: number;
  agent_id: string;
  trigger_name: string | null;
}

interface EventEntry {
  id: number;
  type: string;
  timestamp: Date;
  data: Record<string, unknown>;
}

interface FeatureFlags {
  missionControlEnabled: boolean;
  [key: string]: boolean;
}

// ---------------------------------------------------------------------------
// Mission Control View
// ---------------------------------------------------------------------------

export function MissionControlView() {
  const { data: flags } = useQuery<FeatureFlags>({
    queryKey: ["/api/config/flags"],
    queryFn: async () => {
      const res = await fetch("/api/config/flags");
      if (!res.ok) return { missionControlEnabled: false };
      return res.json();
    },
  });

  if (flags && !flags.missionControlEnabled) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-3">
          <Radio className="h-10 w-10 text-muted-foreground mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium">Mission Control is disabled</p>
            <p className="text-xs text-muted-foreground max-w-xs">
              Enable MISSION_CONTROL_ENABLED in feature flags to activate real-time system observability.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <MissionControlDashboard />;
}

type MCTab = "overview" | "activity" | "watchers" | "timelines";

function MissionControlDashboard() {
  const [tab, setTab] = useState<MCTab>("overview");

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-6 py-3 border-b border-border shrink-0">
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" />
          Mission Control
        </h2>
        <div className="flex items-center gap-1 mt-2">
          {(["overview", "activity", "watchers", "timelines"] as MCTab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "px-3 py-1 text-xs rounded-md transition-colors",
                tab === t ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {tab === "overview" && <OverviewTab />}
        {tab === "activity" && <ActivityTab />}
        {tab === "watchers" && <WatchersTab />}
        {tab === "timelines" && <TimelinesTab />}
      </div>
    </div>
  );
}

function OverviewTab() {
  return (
    <>
      <SystemStatusBar />
      <SystemHealthCards />
      <RecentInvestigationsSection />
      <TriggerStatusSection />
      <RecentEventsSection />
    </>
  );
}

// ---------------------------------------------------------------------------
// 1. System Status Bar
// ---------------------------------------------------------------------------

function SystemStatusBar() {
  const { data: nerveStatus } = useQuery<NerveStatus>({
    queryKey: ["/api/nerve/status"],
    queryFn: async () => {
      const res = await fetch("/api/nerve/status");
      if (!res.ok) return { active: false, triggerCount: 0, lastThresholdEvalAt: null, lastScheduleEvalAt: null, recentFires: [] };
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: insights = [] } = useQuery<unknown[]>({
    queryKey: ["/api/memory/insights"],
    queryFn: async () => {
      const res = await fetch("/api/memory/insights");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: skills = [] } = useQuery<unknown[]>({
    queryKey: ["/api/memory/skills"],
    queryFn: async () => {
      const res = await fetch("/api/memory/skills");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: activeTasks = [] } = useQuery<ActiveTask[]>({
    queryKey: ["/api/tasks/active"],
    queryFn: async () => {
      const res = await fetch("/api/tasks/active");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 10000,
  });

  const lastEval = nerveStatus?.lastThresholdEvalAt || nerveStatus?.lastScheduleEvalAt;
  const lastEvalStr = lastEval ? relativeTime(new Date(lastEval)) : "never";

  return (
    <div className="flex flex-wrap gap-3">
      <StatusChip label="Active Tasks" value={String(activeTasks.length)} color={activeTasks.length > 0 ? "amber" : "dim"} />
      <StatusChip
        label="Nerve System"
        value={`${nerveStatus?.active ? "active" : "disabled"} · ${nerveStatus?.triggerCount || 0} triggers`}
        color={nerveStatus?.active ? "green" : "dim"}
      />
      <StatusChip label="Last Eval" value={lastEvalStr} color="dim" />
      <StatusChip label="Insights Stored" value={String(insights.length)} color="dim" />
      <StatusChip label="Skills Loaded" value={String(skills.length)} color="dim" />
    </div>
  );
}

function StatusChip({ label, value, color }: { label: string; value: string; color: "amber" | "green" | "dim" }) {
  return (
    <div className={cn(
      "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs",
      color === "amber" && "border-amber-500/30 bg-amber-500/5",
      color === "green" && "border-emerald-500/30 bg-emerald-500/5",
      color === "dim" && "border-border bg-muted/30",
    )}>
      <span className={cn(
        "h-1.5 w-1.5 rounded-full",
        color === "amber" && "bg-amber-500",
        color === "green" && "bg-emerald-500",
        color === "dim" && "bg-muted-foreground/40",
      )} />
      <span className="text-muted-foreground">{label}:</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Active Tasks
// ---------------------------------------------------------------------------

function ActiveTasksSection() {
  const { data: tasks = [] } = useQuery<ActiveTask[]>({
    queryKey: ["/api/tasks/active"],
    queryFn: async () => {
      const res = await fetch("/api/tasks/active");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 10000,
  });

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Active Tasks</h3>
      {tasks.length === 0 ? (
        <div className="text-xs text-muted-foreground bg-muted/20 rounded-lg px-4 py-3">
          No active tasks
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <ActiveTaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
    </section>
  );
}

function ActiveTaskCard({ task }: { task: ActiveTask }) {
  const [elapsed, setElapsed] = useState(getElapsedMs(task.started_at));

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsed(getElapsedMs(task.started_at));
    }, 1000);
    return () => clearInterval(timer);
  }, [task.started_at]);

  const source = task.trigger_name
    ? `Trigger: ${task.trigger_name}`
    : task.task_type === "workflow_execution"
      ? "Workflow"
      : "Interactive";

  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-border bg-card">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <Badge variant="outline" className="text-[9px] shrink-0">
            {task.task_type.replace(/_/g, " ")}
          </Badge>
          <span className="text-xs text-muted-foreground truncate">{task.objective.substring(0, 60)}</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span>{formatElapsed(elapsed)}</span>
          <span>Iter {task.iteration}</span>
          <span className="text-[10px]">{source}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="w-20 h-2 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-amber-500 rounded-full transition-all"
            style={{ width: `${Math.min(task.confidence * 100, 100)}%` }}
          />
        </div>
        <span className="text-[10px] text-muted-foreground w-8">
          {(task.confidence * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Event Feed (SSE)
// ---------------------------------------------------------------------------

const MAX_EVENTS = 300;
let eventCounter = 0;

function EventFeedSection() {
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const virtuosoRef = useRef<any>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const eventSource = new EventSource("/api/events/stream");

    eventSource.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === "connected") return;

        const entry: EventEntry = {
          id: eventCounter++,
          type: data.type,
          timestamp: new Date(),
          data,
        };

        setEvents((prev) => {
          const next = [...prev, entry];
          return next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next;
        });

        if (!pausedRef.current && virtuosoRef.current) {
          setTimeout(() => {
            virtuosoRef.current?.scrollToIndex({ index: "LAST", behavior: "smooth" });
          }, 50);
        }
      } catch {
        // ignore parse errors
      }
    };

    eventSource.onerror = () => {
      // Will auto-reconnect
    };

    return () => eventSource.close();
  }, []);

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Event Feed</h3>
        <span className="text-[10px] text-muted-foreground">
          {events.length} events {paused && "· paused"}
        </span>
      </div>
      <div
        className="h-64 rounded-lg border border-border bg-card overflow-hidden"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {events.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
            Waiting for events...
          </div>
        ) : (
          <Virtuoso
            ref={virtuosoRef}
            data={events}
            itemContent={(_, event) => <EventRow event={event} />}
            followOutput={!paused ? "smooth" : false}
            className="h-full"
          />
        )}
      </div>
    </section>
  );
}

function EventRow({ event }: { event: EventEntry }) {
  const { icon, color, text } = formatEvent(event);
  const time = event.timestamp.toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div className="flex items-start gap-2 px-3 py-1.5 border-b border-border/50 text-xs hover:bg-muted/20">
      <span className="text-[10px] text-muted-foreground font-mono shrink-0 pt-0.5">{time}</span>
      <span className={cn("shrink-0 pt-0.5", color)}>{icon}</span>
      <span className={cn("min-w-0 break-words", color === "text-muted-foreground" && "italic")}>{text}</span>
    </div>
  );
}

function formatEvent(event: EventEntry): { icon: string; color: string; text: string } {
  const d = event.data;
  switch (event.type) {
    case "tool_executing":
      return { icon: "🔧", color: "text-blue-400", text: `${d.toolName} called` };
    case "tool_executed":
      return {
        icon: "✓",
        color: d.success ? "text-emerald-400" : "text-red-400",
        text: `${d.toolName} · ${d.rowCount ?? 0} rows · ${d.durationMs}ms`,
      };
    case "gate_blocked":
      return { icon: "✗", color: "text-red-400", text: `BLOCKED: ${(d.reason as string)?.split("\n")[0] || ""}` };
    case "reasoning":
      return { icon: "·", color: "text-muted-foreground", text: (d.plan as string)?.substring(0, 120) || "thinking..." };
    case "task_started":
      return { icon: "⚡", color: "text-amber-400", text: `Task: ${(d.objective as string)?.substring(0, 80)}` };
    case "task_done":
      return { icon: "✓", color: "text-emerald-400 font-medium", text: `Done · confidence ${((d.result as any)?.confidence * 100)?.toFixed(0) || "?"}%` };
    case "task_failed":
      return { icon: "✗", color: "text-red-400 font-medium", text: `Failed: ${(d.error as string)?.split("\n")[0] || "unknown"}` };
    case "subagent_spawned":
      return { icon: "→", color: "text-purple-400", text: `Subagent: ${d.specialization} · ${(d.objective as string)?.substring(0, 60)}` };
    case "subagent_done":
      return { icon: "←", color: "text-purple-400", text: `Subagent ${d.agentId} done · ${d.findingsCount} findings` };
    case "gate_escalated":
      return { icon: "⚠", color: "text-amber-400", text: `Escalated: ${d.toolName} (tier ${(d.approvalRequired as any)?.tier})` };
    case "observation":
      return { icon: "◦", color: "text-foreground/70", text: `Observation (confidence ${((d.confidence as number) * 100)?.toFixed(0)}%)` };
    default:
      return { icon: "·", color: "text-muted-foreground", text: `${event.type}` };
  }
}

// ---------------------------------------------------------------------------
// 4. Recent Trigger Fires
// ---------------------------------------------------------------------------

function RecentTriggersSection() {
  const { data: nerveStatus } = useQuery<NerveStatus>({
    queryKey: ["/api/nerve/status"],
    queryFn: async () => {
      const res = await fetch("/api/nerve/status");
      if (!res.ok) return { active: false, triggerCount: 0, lastThresholdEvalAt: null, lastScheduleEvalAt: null, recentFires: [] };
      return res.json();
    },
    refetchInterval: 30000,
  });

  const fires = nerveStatus?.recentFires || [];

  if (fires.length === 0) return null;

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Recent Trigger Fires</h3>
      <div className="rounded-lg border border-border overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-muted/30">
            <tr>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Trigger Name</th>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Fired At</th>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Metric Value</th>
              <th className="text-left px-3 py-2 font-medium text-muted-foreground">Status</th>
            </tr>
          </thead>
          <tbody>
            {fires.slice(0, 10).map((fire) => (
              <tr key={fire.id} className="border-t border-border/50">
                <td className="px-3 py-2 font-medium">{fire.trigger_name}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(fire.fired_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </td>
                <td className="px-3 py-2 font-mono">
                  {fire.metric_value != null ? fire.metric_value.toFixed(2) : "—"}
                </td>
                <td className="px-3 py-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[9px]",
                      fire.status === "completed" && "border-emerald-500/50 text-emerald-500",
                      fire.status === "failed" && "border-red-500/50 text-red-500",
                      fire.status === "firing" && "border-amber-500/50 text-amber-500",
                    )}
                  >
                    {fire.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 5. Operational State Bar
// ---------------------------------------------------------------------------

interface OperationalState {
  metrics: {
    activeGraphs: number;
    completedGraphs: number;
    failedGraphs: number;
    totalNodesExecuted: number;
    totalInterventions: number;
    avgSurvivability: number;
    avgExecutionTimeMs: number;
    replanRate: number;
    uptimeSince: string;
  };
  systemStatus: "healthy" | "degraded" | "down";
  health: Array<{ component: string; status: string; latencyMs: number }>;
}

function OperationalStateBar() {
  const { data: state } = useQuery<OperationalState>({
    queryKey: ["/api/mission-control/state"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/state");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    refetchInterval: 15000,
  });

  if (!state) return null;

  const m = state.metrics;
  const statusColor = state.systemStatus === "healthy" ? "emerald" : state.systemStatus === "degraded" ? "amber" : "red";

  return (
    <div className="flex flex-wrap gap-3">
      <StatusChip
        label="System"
        value={state.systemStatus}
        color={statusColor === "emerald" ? "green" : statusColor === "red" ? "dim" : "amber"}
      />
      <StatusChip label="Active Graphs" value={String(m.activeGraphs)} color={m.activeGraphs > 0 ? "amber" : "dim"} />
      <StatusChip label="Completed" value={String(m.completedGraphs)} color="green" />
      <StatusChip label="Survivability" value={`${Math.round(m.avgSurvivability * 100)}%`} color={m.avgSurvivability >= 0.7 ? "green" : "amber"} />
      <StatusChip label="Interventions" value={String(m.totalInterventions)} color={m.totalInterventions > 0 ? "amber" : "dim"} />
      <StatusChip label="Replan Rate" value={`${Math.round(m.replanRate * 100)}%`} color={m.replanRate > 0.3 ? "amber" : "dim"} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5b. System Health Cards
// ---------------------------------------------------------------------------

function SystemHealthCards() {
  const { data: state } = useQuery<{ metrics: { activeGraphs: number; completedGraphs: number; avgSurvivability: number; totalInterventions: number } }>({
    queryKey: ["/api/mission-control/state"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/state");
      if (!res.ok) return { metrics: { activeGraphs: 0, completedGraphs: 0, avgSurvivability: 1, totalInterventions: 0 } };
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: recentTasks = [] } = useQuery<unknown[]>({
    queryKey: ["/api/tasks/recent", 20],
    queryFn: async () => {
      const res = await fetch("/api/tasks/recent?limit=20");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: nerveStatus } = useQuery<{ triggerCount: number }>({
    queryKey: ["/api/nerve/status"],
    queryFn: async () => {
      const res = await fetch("/api/nerve/status");
      if (!res.ok) return { triggerCount: 0 };
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: insights = [] } = useQuery<unknown[]>({
    queryKey: ["/api/memory/insights"],
    queryFn: async () => {
      const res = await fetch("/api/memory/insights");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 60000,
  });

  const todayTasks = recentTasks.length;
  const avgConfidence = recentTasks.length > 0
    ? (recentTasks as Array<{ confidence: number }>).reduce((s, t) => s + (t.confidence || 0), 0) / recentTasks.length
    : 0;

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">System Health</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MetricCard label="Investigations" value={String(todayTasks)} sub="recent" />
        <MetricCard label="Avg Confidence" value={`${Math.round(avgConfidence * 100)}%`} sub="last 20" color={avgConfidence >= 0.7 ? "green" : "amber"} />
        <MetricCard label="Triggers Active" value={String(nerveStatus?.triggerCount || 0)} sub="nerve system" />
        <MetricCard label="Insights Stored" value={String(insights.length)} sub="total" />
      </div>
    </section>
  );
}

function MetricCard({ label, value, sub, color }: { label: string; value: string; sub: string; color?: "green" | "amber" }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <div className={cn("text-xl font-bold", color === "green" ? "text-emerald-500" : color === "amber" ? "text-amber-500" : "text-foreground")}>
        {value}
      </div>
      <div className="text-xs font-medium text-foreground mt-0.5">{label}</div>
      <div className="text-[10px] text-muted-foreground">{sub}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5c. Recent Investigations
// ---------------------------------------------------------------------------

interface RecentTask {
  id: string;
  objective: string;
  agent_id: string;
  confidence: number;
  started_at: string;
  completed_at: string | null;
  status: string;
  durationMs: number | null;
  trigger_name: string | null;
}

function RecentInvestigationsSection() {
  const { data: tasks = [] } = useQuery<RecentTask[]>({
    queryKey: ["/api/tasks/recent"],
    queryFn: async () => {
      const res = await fetch("/api/tasks/recent?limit=10");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 15000,
  });

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Recent Investigations</h3>
      {tasks.length === 0 ? (
        <div className="text-xs text-muted-foreground bg-muted/20 rounded-lg px-4 py-3">
          No completed investigations yet
        </div>
      ) : (
        <div className="space-y-1.5">
          {tasks.map((task) => (
            <div key={task.id} className="flex items-center gap-3 px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted/20 transition-colors">
              <Brain className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="text-xs truncate block">{task.objective.substring(0, 60)}</span>
                <span className="text-[10px] text-muted-foreground">{task.agent_id} · {formatRelativeTime(task.completed_at || task.started_at)}</span>
              </div>
              <Badge variant="outline" className={cn("text-[9px]",
                task.confidence >= 0.8 ? "text-emerald-500 border-emerald-500/50" :
                task.confidence >= 0.6 ? "text-amber-500 border-amber-500/50" :
                "text-red-400 border-red-400/50"
              )}>
                {Math.round(task.confidence * 100)}%
              </Badge>
              {task.durationMs && (
                <span className="text-[10px] text-muted-foreground">{formatDuration(task.durationMs)}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 5d. Trigger Status
// ---------------------------------------------------------------------------

interface TriggerDef {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  condition: { type: string; metricQuery?: string; operator?: string; thresholdValue?: number; cron?: string };
  action: { objective: string };
  last_fired_at: string | null;
  fire_count: number;
}

function TriggerStatusSection() {
  const { data: triggers = [] } = useQuery<TriggerDef[]>({
    queryKey: ["/api/nerve/triggers"],
    queryFn: async () => {
      const res = await fetch("/api/nerve/triggers");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 30000,
  });

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
        <Zap className="h-3.5 w-3.5" />
        Trigger Status
      </h3>
      {triggers.length === 0 ? (
        <div className="text-xs text-muted-foreground bg-muted/20 rounded-lg px-4 py-3">
          No triggers registered
        </div>
      ) : (
        <div className="space-y-1.5">
          {triggers.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-4 py-2 rounded-lg border border-border bg-card">
              <span className={cn("h-2 w-2 rounded-full shrink-0", t.is_active ? "bg-emerald-500" : "bg-muted-foreground/40")} />
              <div className="flex-1 min-w-0">
                <span className="text-xs font-medium block">{t.name}</span>
                <span className="text-[10px] text-muted-foreground">{t.description.substring(0, 60)}</span>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground shrink-0">
                <span>Fires: {t.fire_count}</span>
                <span>Last: {t.last_fired_at ? formatRelativeTime(t.last_fired_at) : "Never"}</span>
              </div>
              <Badge variant="outline" className="text-[9px]">
                {t.condition.type === "schedule" ? "schedule" : "threshold"}
              </Badge>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 5e. Recent Events Feed
// ---------------------------------------------------------------------------

interface RecentEvent {
  type: string;
  title: string;
  description: string;
  timestamp: string;
  severity: string;
}

function RecentEventsSection() {
  const { data: events = [] } = useQuery<RecentEvent[]>({
    queryKey: ["/api/events/recent"],
    queryFn: async () => {
      const res = await fetch("/api/events/recent?limit=10");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 15000,
  });

  if (events.length === 0) return null;

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Recent Events</h3>
      <div className="space-y-1">
        {events.map((event, i) => {
          const Icon = event.type === "task_completed" ? CheckCircle
            : event.type === "trigger_fired" ? Zap
            : event.type === "task_failed" ? AlertCircle
            : Brain;
          const color = event.severity === "success" ? "text-emerald-400"
            : event.severity === "warning" ? "text-amber-400"
            : event.severity === "error" ? "text-red-400"
            : "text-blue-400";

          return (
            <div key={i} className="flex items-start gap-2 px-3 py-1.5 text-xs">
              <Icon className={cn("h-3.5 w-3.5 mt-0.5 shrink-0", color)} />
              <div className="flex-1 min-w-0">
                <span className="font-medium">{event.title}</span>
                <span className="text-muted-foreground ml-1">— {event.description.substring(0, 60)}</span>
              </div>
              <span className="text-[10px] text-muted-foreground shrink-0">{formatRelativeTime(event.timestamp)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 6. Activity Tab
// ---------------------------------------------------------------------------

interface ActivityEntryData {
  id: string;
  timestamp: string;
  taskId: string;
  level: string;
  category: string;
  title: string;
  detail: string;
}

interface TaskHistoryEntry {
  id: string;
  objective: string;
  agent_id: string;
  task_type: string;
  confidence: number;
  started_at: string;
  completed_at: string | null;
  status: string;
  durationMs: number | null;
  trigger_name: string | null;
}

function ActivityTab() {
  const { data: history = [] } = useQuery<TaskHistoryEntry[]>({
    queryKey: ["/api/tasks/history"],
    queryFn: async () => {
      const res = await fetch("/api/tasks/history?limit=50");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 10000,
  });

  const { data: entries = [] } = useQuery<ActivityEntryData[]>({
    queryKey: ["/api/mission-control/activity"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/activity?limit=100");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 5000,
  });

  const groupedByDay = history.reduce<Record<string, TaskHistoryEntry[]>>((acc, task) => {
    const day = new Date(task.started_at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    if (!acc[day]) acc[day] = [];
    acc[day].push(task);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
          <Clock className="h-3.5 w-3.5" />
          Task History
        </h3>
        {history.length === 0 ? (
          <div className="text-xs text-muted-foreground bg-muted/20 rounded-lg px-4 py-3">
            No tasks recorded yet. History appears as the agent runtime processes investigations.
          </div>
        ) : (
          <div className="space-y-4 max-h-[400px] overflow-y-auto">
            {Object.entries(groupedByDay).map(([day, tasks]) => (
              <div key={day}>
                <div className="text-[10px] font-medium text-muted-foreground uppercase mb-1.5 sticky top-0 bg-background py-1">{day}</div>
                <div className="space-y-1 pl-3 border-l-2 border-border">
                  {tasks.map((task) => (
                    <div key={task.id} className="flex items-center gap-2 text-xs py-1">
                      <span className={cn("h-2 w-2 rounded-full shrink-0",
                        task.status === "done" || task.status === "completed" ? "bg-emerald-500" :
                        task.status === "failed" ? "bg-red-500" : "bg-amber-500"
                      )} />
                      <span className="truncate flex-1">{task.objective.substring(0, 50)}</span>
                      <Badge variant="outline" className="text-[9px]">{task.agent_id}</Badge>
                      {task.durationMs && <span className="text-[10px] text-muted-foreground">{formatDuration(task.durationMs)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {entries.length > 0 && (
        <section>
          <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
            <BarChart3 className="h-3.5 w-3.5" />
            Execution Activity
          </h3>
          <div className="space-y-1 max-h-[300px] overflow-y-auto rounded-lg border border-border bg-card p-2">
            {entries.slice().reverse().map((entry) => (
              <ActivityEntryRow key={entry.id} entry={entry} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ActivityEntryRow({ entry }: { entry: ActivityEntryData }) {
  const levelColors: Record<string, string> = {
    info: "text-muted-foreground",
    success: "text-emerald-400",
    warning: "text-amber-400",
    error: "text-red-400",
    critical: "text-red-500 font-medium",
  };

  const levelIcons: Record<string, string> = {
    info: "·",
    success: "✓",
    warning: "⚠",
    error: "✗",
    critical: "⚠",
  };

  const time = new Date(entry.timestamp).toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div className="flex items-start gap-2 px-3 py-1.5 text-xs hover:bg-muted/20 rounded">
      <span className="text-[10px] text-muted-foreground font-mono shrink-0 pt-0.5">{time}</span>
      <span className={cn("shrink-0", levelColors[entry.level] || "text-muted-foreground")}>
        {levelIcons[entry.level] || "·"}
      </span>
      <span className="shrink-0">
        <Badge variant="outline" className="text-[9px]">{entry.category}</Badge>
      </span>
      <span className={cn("min-w-0", levelColors[entry.level] || "")}>
        <span className="font-medium">{entry.title}</span>
        {entry.detail && <span className="text-muted-foreground ml-1">— {entry.detail.substring(0, 100)}</span>}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Watchers Tab
// ---------------------------------------------------------------------------

interface WatcherData {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  priority: number;
  events: string[];
}

interface PolicyRuleData {
  id: string;
  name: string;
  description: string;
  priority: number;
  enabled: boolean;
}

interface TrustScoreData {
  capabilityId: string;
  trust: number;
  safetyRating: number;
  reliabilityHistory: number;
  riskClassification: string;
  lastUpdated: string;
}

function WatchersTab() {
  const { data: watchers = [] } = useQuery<WatcherData[]>({
    queryKey: ["/api/mission-control/watchers"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/watchers");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: policies = [] } = useQuery<PolicyRuleData[]>({
    queryKey: ["/api/mission-control/policies"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/policies");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: trustScores = [] } = useQuery<TrustScoreData[]>({
    queryKey: ["/api/mission-control/trust"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/trust");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 15000,
  });

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
          <Eye className="h-3.5 w-3.5" />
          Active Watchers
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {watchers.map((w) => (
            <div key={w.id} className={cn("px-4 py-3 rounded-lg border", w.enabled ? "border-border bg-card" : "border-border/50 bg-muted/20 opacity-60")}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">{w.name}</span>
                <Badge variant="outline" className={cn("text-[9px]", w.enabled ? "text-emerald-500 border-emerald-500/50" : "text-muted-foreground")}>
                  {w.enabled ? "active" : "disabled"}
                </Badge>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">{w.description}</p>
              <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground">
                <span>Priority: {w.priority}</span>
                <span>Events: {w.events.length}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
          <Shield className="h-3.5 w-3.5" />
          Policy Rules
        </h3>
        <div className="rounded-lg border border-border overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-muted/30">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-muted-foreground">Rule</th>
                <th className="text-left px-3 py-2 font-medium text-muted-foreground">Description</th>
                <th className="text-center px-3 py-2 font-medium text-muted-foreground">Priority</th>
                <th className="text-center px-3 py-2 font-medium text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id} className="border-t border-border/50">
                  <td className="px-3 py-2 font-medium">{p.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{p.description}</td>
                  <td className="px-3 py-2 text-center font-mono">{p.priority}</td>
                  <td className="px-3 py-2 text-center">
                    <Badge variant="outline" className={cn("text-[9px]", p.enabled ? "text-emerald-500 border-emerald-500/50" : "text-muted-foreground")}>
                      {p.enabled ? "active" : "off"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {trustScores.length > 0 && (
        <section>
          <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Trust Model</h3>
          <div className="space-y-2">
            {trustScores.map((ts) => (
              <div key={ts.capabilityId} className="flex items-center gap-3 px-4 py-2 rounded-lg border border-border bg-card">
                <span className="text-xs font-mono truncate flex-1">{ts.capabilityId}</span>
                <div className="w-24 h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={cn("h-full rounded-full", ts.trust >= 0.7 ? "bg-emerald-500" : ts.trust >= 0.4 ? "bg-amber-500" : "bg-red-500")}
                    style={{ width: `${Math.min(ts.trust * 100, 100)}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono w-10 text-right">{(ts.trust * 100).toFixed(0)}%</span>
                <Badge variant="outline" className={cn("text-[9px]",
                  ts.riskClassification === "safe" && "text-emerald-500 border-emerald-500/50",
                  ts.riskClassification === "monitored" && "text-amber-500 border-amber-500/50",
                  ts.riskClassification === "restricted" && "text-red-400 border-red-400/50",
                  ts.riskClassification === "blocked" && "text-red-500 border-red-500/50",
                )}>
                  {ts.riskClassification}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Timelines Tab
// ---------------------------------------------------------------------------

interface TimelineData {
  graphId: string;
  taskId: string;
  objective: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  eventCount: number;
  interventionCount: number;
  survivability: { overall: number; level: string } | null;
}

function TimelinesTab() {
  const { data: timelines = [] } = useQuery<TimelineData[]>({
    queryKey: ["/api/mission-control/timelines"],
    queryFn: async () => {
      const res = await fetch("/api/mission-control/timelines");
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 10000,
  });

  return (
    <section>
      <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
        <Play className="h-3.5 w-3.5" />
        Execution Timelines
      </h3>
      {timelines.length === 0 ? (
        <div className="text-xs text-muted-foreground bg-muted/20 rounded-lg px-4 py-3">
          No execution timelines recorded yet. Timelines appear when planner graphs execute.
        </div>
      ) : (
        <div className="space-y-2">
          {timelines.map((tl) => (
            <TimelineCard key={tl.graphId} timeline={tl} />
          ))}
        </div>
      )}
    </section>
  );
}

function TimelineCard({ timeline }: { timeline: TimelineData }) {
  const statusColors: Record<string, string> = {
    active: "text-amber-500 border-amber-500/50",
    completed: "text-emerald-500 border-emerald-500/50",
    failed: "text-red-500 border-red-500/50",
    paused: "text-blue-400 border-blue-400/50",
  };

  const elapsed = timeline.completedAt
    ? formatElapsed(new Date(timeline.completedAt).getTime() - new Date(timeline.startedAt).getTime())
    : formatElapsed(Date.now() - new Date(timeline.startedAt).getTime());

  return (
    <div className="px-4 py-3 rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium truncate max-w-[60%]">{timeline.objective}</span>
        <Badge variant="outline" className={cn("text-[9px]", statusColors[timeline.status] || "")}>
          {timeline.status}
        </Badge>
      </div>
      <div className="flex items-center gap-4 text-[10px] text-muted-foreground">
        <span>Duration: {elapsed}</span>
        <span>Events: {timeline.eventCount}</span>
        <span>Interventions: {timeline.interventionCount}</span>
        {timeline.survivability && (
          <span className={cn(
            timeline.survivability.overall >= 0.7 ? "text-emerald-400" : "text-amber-400"
          )}>
            Survivability: {Math.round(timeline.survivability.overall * 100)}%
          </span>
        )}
      </div>
      <div className="text-[10px] text-muted-foreground mt-1 font-mono">
        Graph: {timeline.graphId.substring(0, 8)}... | Task: {timeline.taskId.substring(0, 8)}...
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function formatRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  return `${days}d ago`;
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function getElapsedMs(startedAt: string): number {
  return Date.now() - new Date(startedAt).getTime();
}

function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes}m ${secs}s`;
}
