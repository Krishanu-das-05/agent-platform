import { describe, it, expect, beforeAll, afterAll } from "vitest";
import WebSocket from "ws";

const WS_URL = process.env.TEST_WS_URL || "ws://localhost:5000/api/agent/ws";
const TIMEOUT = 60_000;

function connectWs(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    ws.on("open", () => resolve(ws));
    ws.on("error", reject);
    setTimeout(() => reject(new Error("WS connection timeout")), 10_000);
  });
}

function waitForMessage(ws: WebSocket, type: string, timeoutMs = 30_000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeoutMs);
    const handler = (data: WebSocket.RawData) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === type) {
          clearTimeout(timer);
          ws.off("message", handler);
          resolve(msg);
        }
      } catch {}
    };
    ws.on("message", handler);
  });
}

function collectMessages(ws: WebSocket, timeoutMs: number): Promise<any[]> {
  return new Promise((resolve) => {
    const messages: any[] = [];
    const timer = setTimeout(() => {
      ws.off("message", handler);
      resolve(messages);
    }, timeoutMs);
    const handler = (data: WebSocket.RawData) => {
      try {
        messages.push(JSON.parse(data.toString()));
      } catch {}
    };
    ws.on("message", handler);
  });
}

describe("Agent Runtime E2E", () => {
  let ws: WebSocket;

  beforeAll(async () => {
    try {
      ws = await connectWs();
    } catch {
      console.warn("Could not connect to dev server. Ensure it's running for E2E tests.");
    }
  }, 15_000);

  afterAll(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
  });

  it("receives task_accepted after start_task", async () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(JSON.stringify({
      type: "start_task",
      threadId: "test-thread-001",
      objective: "List the available tables in the database",
      taskType: "conversational_query",
      modelPreset: "standard",
      userContext: {
        selectedDay: null,
        selectedStation: null,
        selectedType: null,
        selectedHour: null,
        dateRange: null,
        currentPage: "chat",
        language: "en",
      },
    }));

    const accepted = await waitForMessage(ws, "task_accepted");
    expect(accepted.data.taskId).toBeDefined();
    expect(accepted.data.agentId).toBeDefined();
  }, TIMEOUT);

  it("completes a task with summary and confidence", async () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const complete = await waitForMessage(ws, "task_complete", 45_000);
    expect(complete.data.summary).toBeDefined();
    expect(complete.data.summary.length).toBeGreaterThan(0);
    expect(complete.data.confidence).toBeGreaterThan(0);
    expect(complete.data.totalIterations).toBeGreaterThan(0);
  }, TIMEOUT);

  it("handles invalid messages gracefully", async () => {
    const ws2 = await connectWs();

    ws2.send("not json");
    const errMsg = await waitForMessage(ws2, "error", 5_000);
    expect(errMsg.data.error).toContain("Invalid JSON");

    ws2.close();
  }, 15_000);

  it("handles cancel_task", async () => {
    const ws3 = await connectWs();

    ws3.send(JSON.stringify({
      type: "start_task",
      threadId: "test-thread-cancel",
      objective: "Perform a deep investigation into production trends over the last month",
      taskType: "deep_investigation",
      modelPreset: "standard",
      userContext: {
        selectedDay: null,
        selectedStation: null,
        selectedType: null,
        selectedHour: null,
        dateRange: null,
        currentPage: "chat",
        language: "en",
      },
    }));

    const accepted = await waitForMessage(ws3, "task_accepted");
    const taskId = accepted.data.taskId;

    // Wait briefly then cancel
    await new Promise((r) => setTimeout(r, 1000));

    ws3.send(JSON.stringify({ type: "cancel_task", taskId }));
    const cancelled = await waitForMessage(ws3, "task_cancelled", 5_000);
    expect(cancelled.data.taskId).toBe(taskId);

    ws3.close();
  }, TIMEOUT);

  it("rejects start_task without required fields", async () => {
    const ws4 = await connectWs();

    ws4.send(JSON.stringify({
      type: "start_task",
      threadId: "",
      objective: "",
      taskType: "conversational_query",
      modelPreset: "standard",
      userContext: {},
    }));

    const errMsg = await waitForMessage(ws4, "error", 5_000);
    expect(errMsg.data.error).toContain("required");

    ws4.close();
  }, 15_000);
});
