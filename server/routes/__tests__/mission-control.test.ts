import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { Server } from "http";
import { createServer } from "http";

vi.mock("../../db/connection", () => ({
  query: vi.fn(async (sql: string) => {
    if (sql.includes("runtime_tasks")) {
      return { rows: [], rowCount: 0 };
    }
    return { rows: [], rowCount: 0 };
  }),
}));

vi.mock("../../agent-runtime/index", () => ({
  onMissionControlBatch: vi.fn(),
  offMissionControlBatch: vi.fn(),
}));

import { registerMissionControlRoutes } from "../mission-control";

describe("Mission Control Routes", () => {
  let app: express.Express;
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    app = express();
    app.use(express.json());
    registerMissionControlRoutes(app);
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

  it("GET /api/tasks/active returns empty array when no running tasks", async () => {
    const res = await fetch(`${baseUrl}/api/tasks/active`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBe(0);
  });

  it("GET /api/events/stream sets correct SSE headers", async () => {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/events/stream`, {
      signal: controller.signal,
      headers: { Accept: "text/event-stream" },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("connection")).toBe("keep-alive");

    controller.abort();
  });
});
