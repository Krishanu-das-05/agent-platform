import type { Express, Request, Response } from "express";
import { query } from "../db/connection";
import { onMissionControlBatch, offMissionControlBatch } from "../agent-runtime/index";
import type { RuntimeEvent } from "../agent-runtime/index";
import { getExecutionStream } from "../platform/mission-control/execution-stream";
import { getReplayEngine } from "../platform/mission-control/execution-replay";
import { getActivityFeed } from "../platform/mission-control/runtime-activity-feed";
import { getOperationalState } from "../platform/mission-control/operational-state";
import { getWatcherRuntime } from "../platform/watchers/watcher-runtime";
import { getPolicyEngine } from "../platform/watchers/policy-engine";

export function registerMissionControlRoutes(app: Express): void {
  // GET /api/tasks/active — returns all running/queued tasks
  app.get("/api/tasks/active", async (_req: Request, res: Response) => {
    try {
      const result = await query<{
        id: string;
        task_type: string;
        objective: string;
        status: string;
        started_at: string;
        iteration: number;
        confidence: number;
        agent_id: string;
        trigger_name: string | null;
      }>(
        `SELECT id, task_type, objective, status, started_at, iteration, confidence, agent_id, trigger_name
         FROM runtime_tasks
         WHERE status IN ('running', 'queued')
         ORDER BY started_at DESC
         LIMIT 20`
      );
      res.json(result.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch active tasks" });
    }
  });

  // GET /api/events/stream — Server-Sent Events endpoint (enhanced)
  app.get("/api/events/stream", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);

    const pingInterval = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 15000);

    const runtimeListener = (events: RuntimeEvent[]) => {
      const stream = getExecutionStream();
      const feed = getActivityFeed();
      for (const event of events) {
        try {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
          const taskId = (event as any).taskId || "unknown";
          stream.ingestRuntimeEvent(taskId, event);
        } catch {}
      }
    };

    const streamUnsub = getExecutionStream().onEvent((streamEvent) => {
      try {
        res.write(`data: ${JSON.stringify({ type: "execution_stream", ...streamEvent })}\n\n`);
      } catch {}
    });

    const feedUnsub = getActivityFeed().onEntry((entry) => {
      try {
        res.write(`data: ${JSON.stringify({ type: "activity_entry", ...entry })}\n\n`);
      } catch {}
    });

    onMissionControlBatch(runtimeListener);

    req.on("close", () => {
      clearInterval(pingInterval);
      offMissionControlBatch(runtimeListener);
      streamUnsub();
      feedUnsub();
    });
  });

  // --- Execution Stream ---
  app.get("/api/mission-control/stream/events", (req: Request, res: Response) => {
    const stream = getExecutionStream();
    const taskId = req.query.taskId as string | undefined;
    const graphId = req.query.graphId as string | undefined;
    const type = req.query.type as string | undefined;
    const since = req.query.since as string | undefined;
    const events = stream.getEvents({ taskId, graphId, type: type as any, since });
    res.json(events.slice(-100));
  });

  app.get("/api/mission-control/stream/recent", (_req: Request, res: Response) => {
    const stream = getExecutionStream();
    res.json(stream.getRecentEvents(50));
  });

  // --- Timelines ---
  app.get("/api/mission-control/timelines", (_req: Request, res: Response) => {
    const stream = getExecutionStream();
    const timelines = stream.getAllTimelines().map((t) => ({
      graphId: t.graphId,
      taskId: t.taskId,
      objective: t.objective,
      status: t.status,
      startedAt: t.startedAt,
      completedAt: t.completedAt,
      eventCount: t.events.length,
      interventionCount: t.interventions.length,
      survivability: t.survivabilityHistory.length > 0
        ? t.survivabilityHistory[t.survivabilityHistory.length - 1].score
        : null,
    }));
    res.json(timelines);
  });

  app.get("/api/mission-control/timelines/active", (_req: Request, res: Response) => {
    const stream = getExecutionStream();
    const active = stream.getActiveTimelines().map((t) => ({
      graphId: t.graphId,
      taskId: t.taskId,
      objective: t.objective,
      status: t.status,
      startedAt: t.startedAt,
      eventCount: t.events.length,
      interventionCount: t.interventions.length,
    }));
    res.json(active);
  });

  app.get("/api/mission-control/timelines/:graphId", (req: Request, res: Response) => {
    const stream = getExecutionStream();
    const timeline = stream.getTimeline(req.params.graphId);
    if (!timeline) return res.status(404).json({ error: "Timeline not found" });
    res.json(timeline);
  });

  // --- Replay ---
  app.post("/api/mission-control/replay/create", (req: Request, res: Response) => {
    const { graphId } = req.body;
    if (!graphId) return res.status(400).json({ error: "graphId required" });

    const stream = getExecutionStream();
    const timeline = stream.getTimeline(graphId);
    if (!timeline) return res.status(404).json({ error: "Timeline not found" });

    const replay = getReplayEngine();
    const session = replay.createSession(timeline);
    res.json(session);
  });

  app.get("/api/mission-control/replay/:sessionId", (req: Request, res: Response) => {
    const replay = getReplayEngine();
    const session = replay.getSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "Session not found" });
    res.json(session);
  });

  app.post("/api/mission-control/replay/:sessionId/advance", (req: Request, res: Response) => {
    const replay = getReplayEngine();
    const frame = replay.advanceFrame(req.params.sessionId);
    if (!frame) return res.json({ done: true });
    res.json(frame);
  });

  app.post("/api/mission-control/replay/:sessionId/seek", (req: Request, res: Response) => {
    const { frameIndex } = req.body;
    if (typeof frameIndex !== "number") return res.status(400).json({ error: "frameIndex required" });
    const replay = getReplayEngine();
    const frame = replay.seekTo(req.params.sessionId, frameIndex);
    if (!frame) return res.status(404).json({ error: "Frame not found" });
    res.json(frame);
  });

  app.delete("/api/mission-control/replay/:sessionId", (req: Request, res: Response) => {
    getReplayEngine().destroySession(req.params.sessionId);
    res.json({ success: true });
  });

  // --- Activity Feed ---
  app.get("/api/mission-control/activity", (req: Request, res: Response) => {
    const feed = getActivityFeed();
    const limit = parseInt(req.query.limit as string) || 50;
    const minLevel = req.query.minLevel as string | undefined;
    const entries = feed.getEntries({ maxEntries: limit, minLevel: minLevel as any });
    res.json(entries);
  });

  app.get("/api/mission-control/activity/:taskId", (req: Request, res: Response) => {
    const feed = getActivityFeed();
    const entries = feed.getByTask(req.params.taskId);
    res.json(entries);
  });

  // --- Operational State ---
  app.get("/api/mission-control/state", (_req: Request, res: Response) => {
    const ops = getOperationalState();
    res.json({
      metrics: ops.getMetrics(),
      systemStatus: ops.getSystemStatus(),
      health: ops.getHealthIndicators(),
    });
  });

  app.get("/api/mission-control/state/agents", (_req: Request, res: Response) => {
    const ops = getOperationalState();
    res.json(ops.getAgentStates());
  });

  // --- Watcher Status ---
  app.get("/api/mission-control/watchers", (_req: Request, res: Response) => {
    const runtime = getWatcherRuntime();
    const watchers = runtime.getWatchers().map((w) => ({
      id: w.id,
      name: w.name,
      description: w.description,
      enabled: w.enabled,
      priority: w.priority,
      events: w.events,
    }));
    res.json(watchers);
  });

  app.get("/api/mission-control/interventions", (req: Request, res: Response) => {
    const runtime = getWatcherRuntime();
    const graphId = req.query.graphId as string | undefined;
    res.json(runtime.getInterventions(graphId));
  });

  // --- Policy & Trust ---
  app.get("/api/mission-control/policies", (_req: Request, res: Response) => {
    const engine = getPolicyEngine();
    const rules = engine.getRules().map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      priority: r.priority,
      enabled: r.enabled,
    }));
    res.json(rules);
  });

  app.get("/api/mission-control/trust", (_req: Request, res: Response) => {
    const engine = getPolicyEngine();
    res.json(engine.getAllTrustScores());
  });

  // --- Survivability ---
  app.get("/api/mission-control/survivability/:graphId", (req: Request, res: Response) => {
    const runtime = getWatcherRuntime();
    const snapshots = runtime.getSnapshots(req.params.graphId);
    if (snapshots.length === 0) return res.status(404).json({ error: "No snapshots found" });
    const latest = snapshots[snapshots.length - 1];
    res.json(latest.survivabilityScore);
  });

  // --- Nerve Triggers ---
  app.get("/api/nerve/triggers", async (_req: Request, res: Response) => {
    try {
      const result = await query<{
        id: string;
        name: string;
        description: string;
        is_active: boolean;
        condition: unknown;
        action: unknown;
        cooldown_minutes: number;
        last_fired_at: string | null;
        notify_personas: string[];
        fire_count: number;
      }>(`
        SELECT td.*,
          COALESCE(fc.cnt, 0)::int as fire_count
        FROM trigger_definitions td
        LEFT JOIN (
          SELECT trigger_id, COUNT(*) as cnt
          FROM trigger_fire_log
          GROUP BY trigger_id
        ) fc ON fc.trigger_id = td.id::text
        ORDER BY td.name
      `);
      res.json(result.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch triggers" });
    }
  });

  // --- Recent Tasks ---
  app.get("/api/tasks/recent", async (req: Request, res: Response) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);
      const result = await query<{
        id: string;
        objective: string;
        agent_id: string;
        confidence: number;
        started_at: string;
        completed_at: string | null;
        status: string;
        trigger_name: string | null;
      }>(`
        SELECT id, objective, agent_id, confidence, started_at, completed_at, status, trigger_name
        FROM runtime_tasks
        WHERE status IN ('done', 'failed', 'completed')
        ORDER BY completed_at DESC NULLS LAST, started_at DESC
        LIMIT $1
      `, [limit]);

      const mapped = result.rows.map((row) => ({
        ...row,
        durationMs: row.completed_at && row.started_at
          ? new Date(row.completed_at).getTime() - new Date(row.started_at).getTime()
          : null,
      }));
      res.json(mapped);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch recent tasks" });
    }
  });

  // --- Task History (for activity timeline) ---
  app.get("/api/tasks/history", async (req: Request, res: Response) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
      const result = await query<{
        id: string;
        objective: string;
        agent_id: string;
        task_type: string;
        confidence: number;
        started_at: string;
        completed_at: string | null;
        status: string;
        trigger_name: string | null;
      }>(`
        SELECT id, objective, agent_id, task_type, confidence, started_at, completed_at, status, trigger_name
        FROM runtime_tasks
        ORDER BY started_at DESC
        LIMIT $1
      `, [limit]);

      const mapped = result.rows.map((row) => ({
        ...row,
        durationMs: row.completed_at && row.started_at
          ? new Date(row.completed_at).getTime() - new Date(row.started_at).getTime()
          : null,
      }));
      res.json(mapped);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch task history" });
    }
  });

  // --- Events Recent (mixed feed) ---
  app.get("/api/events/recent", async (req: Request, res: Response) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);

      const [tasksResult, firesResult, insightsResult] = await Promise.all([
        query<{ id: string; objective: string; status: string; completed_at: string; confidence: number }>(`
          SELECT id, objective, status, completed_at, confidence
          FROM runtime_tasks
          WHERE status IN ('done', 'completed', 'failed')
            AND completed_at IS NOT NULL
          ORDER BY completed_at DESC
          LIMIT $1
        `, [limit]),
        query<{ id: string; trigger_name: string; fired_at: string; metric_value: number | null; status: string }>(`
          SELECT id, trigger_name, fired_at, metric_value, status
          FROM trigger_fire_log
          ORDER BY fired_at DESC
          LIMIT $1
        `, [limit]),
        query<{ id: string; title: string; created_at: string; insight_type: string }>(`
          SELECT id, title, created_at, insight_type
          FROM insight_vault
          ORDER BY created_at DESC
          LIMIT $1
        `, [limit]),
      ]);

      const events: Array<{ type: string; title: string; description: string; timestamp: string; severity: string }> = [];

      for (const task of tasksResult.rows) {
        events.push({
          type: task.status === "failed" ? "task_failed" : "task_completed",
          title: task.status === "failed" ? "Task Failed" : "Investigation Complete",
          description: task.objective.substring(0, 80),
          timestamp: task.completed_at,
          severity: task.status === "failed" ? "error" : "success",
        });
      }

      for (const fire of firesResult.rows) {
        events.push({
          type: "trigger_fired",
          title: `Trigger: ${fire.trigger_name}`,
          description: fire.metric_value != null ? `Metric value: ${fire.metric_value}` : "Condition met",
          timestamp: fire.fired_at,
          severity: "warning",
        });
      }

      for (const insight of insightsResult.rows) {
        events.push({
          type: "insight_stored",
          title: "Insight Stored",
          description: insight.title,
          timestamp: insight.created_at,
          severity: "info",
        });
      }

      events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      res.json(events.slice(0, limit));
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch recent events" });
    }
  });
}
