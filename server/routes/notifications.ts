import type { Express, Request, Response } from "express";
import { query } from "../db/connection";

interface NotificationRow {
  id: string;
  event_type: string;
  severity: string;
  domain: string | null;
  task_id: string | null;
  summary: string;
  target_personas: string[];
  channel: string;
  delivered_at: string;
  acknowledged: boolean;
}

export interface NotificationAction {
  type: "start_investigation" | "view_report" | "acknowledge" | "view_board";
  label: string;
  payload: Record<string, unknown>;
}

function buildNotificationAction(row: NotificationRow): NotificationAction | null {
  const summary = row.summary || "";

  if (row.event_type === "trigger_fired") {
    const objectiveMatch = summary.match(/^(.+?):/);
    const triggerName = objectiveMatch ? objectiveMatch[1] : row.event_type;
    return {
      type: "start_investigation",
      label: "Investigate Now",
      payload: {
        objective: extractObjectiveFromSummary(summary, triggerName),
      },
    };
  }

  if (row.event_type === "workflow_completed") {
    return {
      type: "view_report",
      label: "View Report",
      payload: { taskId: row.task_id },
    };
  }

  return {
    type: "acknowledge",
    label: "Mark as read",
    payload: {},
  };
}

function extractObjectiveFromSummary(summary: string, triggerName: string): string {
  const afterColon = summary.split(": ").slice(1).join(": ");
  if (afterColon && afterColon.length > 20) return afterColon;
  return `Investigate alert: ${triggerName}`;
}

export function registerNotificationRoutes(app: Express): void {
  app.get("/api/notifications", async (req: Request, res: Response) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
      const unreadOnly = req.query.unread_only === "true";
      const persona = req.query.persona as string | undefined;

      let sql = `SELECT * FROM notification_log WHERE 1=1`;
      const params: unknown[] = [];
      let idx = 1;

      if (unreadOnly) {
        sql += ` AND acknowledged = false`;
      }
      if (persona) {
        sql += ` AND target_personas @> $${idx}::jsonb`;
        params.push(JSON.stringify([persona]));
        idx++;
      }

      sql += ` ORDER BY delivered_at DESC LIMIT $${idx}`;
      params.push(limit);

      const result = await query<NotificationRow>(sql, params as any);

      const mapped = result.rows.map((row) => {
        const action = buildNotificationAction(row);
        return {
          id: row.id,
          type: row.event_type,
          title: row.summary.split(": ")[0] || row.summary,
          body: row.summary.split(": ").slice(1).join(": ") || row.summary,
          severity: row.severity,
          persona: Array.isArray(row.target_personas) ? row.target_personas[0] : null,
          taskId: row.task_id,
          read: row.acknowledged,
          createdAt: row.delivered_at,
          action,
        };
      });

      res.json(mapped);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  app.post("/api/notifications/:id/read", async (req: Request, res: Response) => {
    try {
      await query(
        `UPDATE notification_log SET acknowledged = true WHERE id = $1`,
        [req.params.id]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to mark notification as read" });
    }
  });

  app.get("/api/notifications/count", async (req: Request, res: Response) => {
    try {
      const persona = req.query.persona as string | undefined;
      let sql = `SELECT count(*)::int as cnt FROM notification_log WHERE acknowledged = false`;
      const params: unknown[] = [];

      if (persona) {
        sql += ` AND target_personas @> $1::jsonb`;
        params.push(JSON.stringify([persona]));
      }

      const result = await query<{ cnt: number }>(sql, params as any);
      res.json({ unread: result.rows[0]?.cnt ?? 0 });
    } catch (err) {
      res.status(500).json({ error: "Failed to count notifications" });
    }
  });
}
