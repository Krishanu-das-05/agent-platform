import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { Server } from "http";
import { createServer } from "http";

const mockDb = new Map<string, unknown>();

vi.mock("../../db/connection", () => ({
  query: vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes("INSERT INTO boards")) {
      const [id, name, domain, owner, widgets] = params as string[];
      mockDb.set(id, { id, name, domain, owner_id: owner, widgets: JSON.parse(widgets), created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("SELECT * FROM boards")) {
      const rows = [...mockDb.values()];
      return { rows, rowCount: rows.length };
    }
    if (sql.includes("DELETE FROM boards")) {
      const id = (params as string[])[0];
      mockDb.delete(id);
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }),
}));

vi.mock("../../auth/identity", () => ({
  resolveUserId: () => "test-user",
}));

import { registerBoardRoutes } from "../boards";

describe("Board Routes", () => {
  let app: express.Express;
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    mockDb.clear();
    app = express();
    app.use(express.json());
    registerBoardRoutes(app);
    server = createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("POST creates a board and GET returns it", async () => {
    const createRes = await fetch(`${baseUrl}/api/boards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "board-1", name: "Test Board", widgets: [{ id: "w1" }] }),
    });
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    expect(created.id).toBe("board-1");
    expect(created.name).toBe("Test Board");

    const getRes = await fetch(`${baseUrl}/api/boards`);
    expect(getRes.status).toBe(200);
    const boards = await getRes.json();
    expect(boards.length).toBeGreaterThanOrEqual(1);
    expect(boards.some((b: { id: string }) => b.id === "board-1")).toBe(true);
  });

  it("DELETE removes board from GET response", async () => {
    await fetch(`${baseUrl}/api/boards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "board-del", name: "To Delete", widgets: [] }),
    });

    const delRes = await fetch(`${baseUrl}/api/boards/board-del`, { method: "DELETE" });
    expect(delRes.status).toBe(200);
    const delBody = await delRes.json();
    expect(delBody.success).toBe(true);

    const getRes = await fetch(`${baseUrl}/api/boards`);
    const boards = await getRes.json();
    expect(boards.some((b: { id: string }) => b.id === "board-del")).toBe(false);
  });
});
