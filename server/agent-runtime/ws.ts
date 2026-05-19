import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import type { IncomingMessage } from "http";
import { resolveUserId, detectAuthProvider } from "../auth/identity";
import { query as dbQuery } from "../db/connection";
import type { ClientMessage, UserContext } from "./types";
import { AgentRuntime } from "./runtime";
import { createDbStatePersister } from "./runtime";
import { createRuntimeLLM } from "./llm";
import type { RuntimeEvent } from "./event-emitter";
import { createGovernanceGate } from "../platform/governance/gate";
import { getTaskConfig } from "./task-config";
import { setDelegationContext } from "../agents/tools/delegate-tools";
import { getActiveDomainClassifier } from "./domain-bridge";
import { triggerWorkflowRun, waitForWorkflowRun } from "./workflow-bridge";

// ---------------------------------------------------------------------------
// Agent Runtime WebSocket — /api/agent/ws
// ---------------------------------------------------------------------------

const activeTasks = new Map<string, AgentRuntime>();

function safeSend(ws: WebSocket, type: string, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, data }));
  }
}


async function handleAgentConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const wsUserId = resolveUserId(req);
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  let activeTaskId: string | null = null;

  keepaliveTimer = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.ping();
    }
  }, 15_000);

  ws.on("pong", () => {
    // Connection is alive
  });

  ws.on("close", () => {
    if (keepaliveTimer) clearInterval(keepaliveTimer);
    if (activeTaskId) {
      const runtime = activeTasks.get(activeTaskId);
      if (runtime) runtime.cancel();
    }
  });

  ws.on("error", (err) => {
    console.error("[agent-ws] WebSocket error:", err.message);
    if (keepaliveTimer) clearInterval(keepaliveTimer);
  });

  ws.on("message", async (rawData) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(rawData.toString());
    } catch {
      safeSend(ws, "error", { error: "Invalid JSON message" });
      return;
    }

    switch (msg.type) {
      case "start_task":
        if (activeTaskId && activeTasks.has(activeTaskId)) {
          safeSend(ws, "error", { error: "A task is already running on this connection. Cancel it first." });
          break;
        }
        activeTaskId = await handleStartTask(ws, msg, wsUserId);
        break;
      case "approve_action":
        handleApproval(ws, msg);
        break;
      case "pause_task":
        handlePause(ws, msg.taskId);
        break;
      case "cancel_task":
        handleCancel(ws, msg.taskId);
        break;
      case "checkpoint_accept":
        safeSend(ws, "checkpoint_acknowledged", { taskId: msg.taskId });
        break;
      default:
        safeSend(ws, "error", { error: `Unknown message type: ${(msg as any).type}` });
    }
  });
}

async function handleStartTask(
  ws: WebSocket,
  msg: Extract<ClientMessage, { type: "start_task" }> & { history?: Array<{ role: string; content: string }> },
  userId: string
): Promise<string | null> {
  const { threadId, objective, taskType, userContext, modelPreset = "standard" } = msg;
  const mode = (msg as any).mode || "agent";
  const workflowId = (msg as any).workflowId as string | undefined;

  if (!threadId || !objective) {
    safeSend(ws, "error", { error: "threadId and objective are required" });
    return null;
  }

  if (mode === "workflow" && workflowId) {
    return handleWorkflowMode(ws, workflowId, objective);
  }

  if (detectAuthProvider() !== "none") {
    try {
      const ownerCheck = await dbQuery<{ user_id: string }>(
        `SELECT user_id FROM copilot_threads WHERE thread_id = $1`,
        [threadId]
      );
      if (ownerCheck.rows.length > 0 && ownerCheck.rows[0].user_id !== userId) {
        safeSend(ws, "error", { error: "Thread not found or access denied" });
        return null;
      }
    } catch {
      // Fail open on DB error in local dev
    }
  }

  const agentId = taskType === "deep_investigation" ? "orchestrator" : getActiveDomainClassifier()(objective);

  // Build enhanced objective with conversation history context
  const history = (msg as any).history as Array<{ role: string; content: string }> | undefined;
  let enhancedObjective = objective;
  if (history && history.length > 0) {
    const historyContext = history
      .slice(-6)
      .map((h) => `${h.role}: ${h.content}`)
      .join("\n");
    enhancedObjective = `## Conversation History\n${historyContext}\n\n## Current Question\n${objective}`;
  }

  const llm = createRuntimeLLM(modelPreset, agentId);
  const taskConfig = getTaskConfig(taskType);
  const governanceGate = createGovernanceGate(taskConfig.maxTier);
  const persister = createDbStatePersister();

  const runtime = new AgentRuntime(
    {
      taskType,
      objective: enhancedObjective,
      userId,
      threadId,
      agentId,
      modelPreset,
      userContext,
    },
    llm,
    governanceGate,
    persister
  );

  const taskId = runtime.getTaskId();
  activeTasks.set(taskId, runtime);

  // Set delegation context for orchestrator tasks
  if (agentId === "orchestrator") {
    setDelegationContext({ userId, threadId, parentTaskId: taskId });
  }

  // Hybrid mode: inject run_workflow tool context into the objective
  if (mode === "hybrid" && workflowId) {
    const wfName = await getWorkflowName(workflowId);
    if (wfName) {
      runtime.getEventEmitter().onEvent(() => {});
      llm.setMemoryContext(
        `\n\nYou have access to a workflow named "${wfName}" (id: ${workflowId}). ` +
        `If relevant data could be obtained by running this workflow, mention it in your analysis. ` +
        `The workflow is available as additional context for this investigation.`
      );
    }
  }

  safeSend(ws, "task_accepted", { taskId, agentId });

  const emitter = runtime.getEventEmitter();
  emitter.onEvent((event: RuntimeEvent) => {
    safeSend(ws, "runtime_event", event);
  });

  try {
    const result = await runtime.run();
    safeSend(ws, "task_complete", result);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    safeSend(ws, "task_error", { taskId, error });
  } finally {
    activeTasks.delete(taskId);
  }

  return taskId;
}

function handleApproval(
  ws: WebSocket,
  msg: Extract<ClientMessage, { type: "approve_action" }>
): void {
  const runtime = activeTasks.get(msg.taskId);
  if (!runtime) {
    safeSend(ws, "error", { error: `No active task: ${msg.taskId}` });
    return;
  }

  runtime.resumeTask({
    decision: msg.decision,
    userId: "operator",
    reason: msg.modification || undefined,
  });
}

function handlePause(ws: WebSocket, taskId: string): void {
  const runtime = activeTasks.get(taskId);
  if (!runtime) {
    safeSend(ws, "error", { error: `No active task: ${taskId}` });
    return;
  }
  runtime.cancel();
  safeSend(ws, "task_paused", { taskId });
}

function handleCancel(ws: WebSocket, taskId: string): void {
  const runtime = activeTasks.get(taskId);
  if (!runtime) {
    safeSend(ws, "error", { error: `No active task: ${taskId}` });
    return;
  }
  runtime.cancel();
  activeTasks.delete(taskId);
  safeSend(ws, "task_cancelled", { taskId });
}

async function handleWorkflowMode(ws: WebSocket, workflowId: string, objective: string): Promise<string | null> {
  try {
    safeSend(ws, "task_accepted", { taskId: `wf_${workflowId}`, agentId: "workflow" });
    safeSend(ws, "runtime_event", { type: "workflow_executing", workflowId, name: objective });

    const runResult = await triggerWorkflowRun(workflowId, { source: "chat_workflow_mode" });
    const result = await waitForWorkflowRun(runResult.runId, 120_000);

    safeSend(ws, "task_complete", {
      taskId: `wf_${workflowId}`,
      status: result.status === "completed" ? "done" : "failed",
      summary: result.summary || "Workflow completed.",
      blocks: result.blocks ?? null,
      confidence: 1,
      totalIterations: 1,
      durationMs: result.durationMs ?? 0,
      findings: [],
    });
  } catch (err) {
    safeSend(ws, "task_error", { taskId: `wf_${workflowId}`, error: err instanceof Error ? err.message : "Workflow failed" });
  }
  return null;
}

async function getWorkflowName(workflowId: string): Promise<string | null> {
  try {
    const result = await dbQuery<{ name: string }>(`SELECT name FROM workflows WHERE id = $1`, [workflowId]);
    return result.rows[0]?.name ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// WebSocket Server Setup
// ---------------------------------------------------------------------------

export function registerAgentWebSocket(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "", `http://${request.headers.host}`);
    if (url.pathname === "/api/agent/ws") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", handleAgentConnection);

  console.log("[agent-runtime] WebSocket registered at /api/agent/ws");
}

// ---------------------------------------------------------------------------
// Active task access (for REST endpoints or Mission Control)
// ---------------------------------------------------------------------------

export function getActiveTask(taskId: string): AgentRuntime | undefined {
  return activeTasks.get(taskId);
}

export function getActiveTaskCount(): number {
  return activeTasks.size;
}

export function getAllActiveTasks(): Map<string, AgentRuntime> {
  return activeTasks;
}
