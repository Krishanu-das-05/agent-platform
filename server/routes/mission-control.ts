import type { Express, Request, Response } from "express";
import { query } from "../db/connection";
import { onMissionControlBatch, offMissionControlBatch } from "../agent-runtime/index";
import type { RuntimeEvent } from "../agent-runtime/index";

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

  // GET /api/events/stream — Server-Sent Events endpoint
  app.get("/api/events/stream", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    // Send initial connection event
    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);

    // Keep-alive ping every 15 seconds
    const pingInterval = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 15000);

    // Subscribe to mission control events
    const listener = (events: RuntimeEvent[]) => {
      for (const event of events) {
        try {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        } catch {
          // Client disconnected
        }
      }
    };

    onMissionControlBatch(listener);

    // Cleanup on client disconnect
    req.on("close", () => {
      clearInterval(pingInterval);
      offMissionControlBatch(listener);
    });
  });
}
