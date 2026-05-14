import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Virtuoso } from "react-virtuoso";
import { Activity, Zap, Brain, Wrench, AlertTriangle, CheckCircle, XCircle, Radio } from "lucide-react";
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

function MissionControlDashboard() {
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-6 py-3 border-b border-border shrink-0">
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" />
          Mission Control
        </h2>
        <p className="text-xs text-muted-foreground">Real-time system observability</p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <SystemStatusBar />
        <ActiveTasksSection />
        <EventFeedSection />
        <RecentTriggersSection />
      </div>
    </div>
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
