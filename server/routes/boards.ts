import type { Express, Request, Response } from "express";
import { query } from "../db/connection";
import { resolveUserId } from "../auth/identity";

interface BoardRow {
  id: string;
  name: string;
  domain: string;
  owner_id: string;
  layout_config: unknown;
  widgets: unknown;
  created_at: string;
  updated_at: string;
}

export function registerBoardRoutes(app: Express): void {
  app.get("/api/boards", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const result = await query<BoardRow>(
        `SELECT * FROM boards WHERE owner_id = $1 ORDER BY updated_at DESC`,
        [userId]
      );
      res.json(result.rows.map(row => ({
        id: row.id,
        name: row.name,
        widgets: row.widgets,
        layout: "grid",
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })));
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch boards" });
    }
  });

  app.post("/api/boards", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const { id, name, widgets, domain } = req.body;

      if (!id || !name) {
        return res.status(400).json({ error: "id and name are required" });
      }

      await query(
        `INSERT INTO boards (id, name, domain, owner_id, widgets, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           widgets = EXCLUDED.widgets,
           updated_at = NOW()`,
        [id, name, domain || "default", userId, JSON.stringify(widgets || [])]
      );

      res.json({ id, name, widgets: widgets || [] });
    } catch (err) {
      res.status(500).json({ error: "Failed to save board" });
    }
  });

  app.delete("/api/boards/:id", async (req: Request, res: Response) => {
    try {
      await query(`DELETE FROM boards WHERE id = $1`, [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to delete board" });
    }
  });
}
