import type { Express, Request, Response } from "express";
import { query } from "../db/connection";

export function registerChatHistoryRoutes(app: Express): void {
  app.get("/api/chat/history", async (req: Request, res: Response) => {
    try {
      const threadId = req.query.threadId as string;
      const limit = Math.min(parseInt(req.query.limit as string) || 30, 100);

      if (!threadId) {
        return res.status(400).json({ error: "threadId is required" });
      }

      const result = await query<{
        id: string;
        role: string;
        content: string;
        blocks: unknown;
        created_at: string;
      }>(
        `SELECT id, role, content, blocks, created_at
         FROM public.chat_messages
         WHERE thread_id = $1
         ORDER BY created_at ASC
         LIMIT $2`,
        [threadId, limit]
      );

      const messages = result.rows.map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        blocks: row.blocks ?? null,
        createdAt: row.created_at,
      }));

      res.json(messages);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch chat history" });
    }
  });

  app.post("/api/chat/history", async (req: Request, res: Response) => {
    try {
      const { threadId, role, content, blocks } = req.body;

      if (!threadId || !role || !content) {
        return res.status(400).json({ error: "threadId, role, and content are required" });
      }

      if (role !== "user" && role !== "assistant") {
        return res.status(400).json({ error: "role must be 'user' or 'assistant'" });
      }

      const result = await query<{ id: string; created_at: string }>(
        `INSERT INTO public.chat_messages (thread_id, role, content, blocks)
         VALUES ($1, $2, $3, $4)
         RETURNING id, created_at`,
        [threadId, role, content, blocks ? JSON.stringify(blocks) : null]
      );

      const row = result.rows[0];
      res.json({ id: row.id, createdAt: row.created_at });
    } catch (err) {
      res.status(500).json({ error: "Failed to save message" });
    }
  });
}
