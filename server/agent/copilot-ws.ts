import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import type { IncomingMessage } from "http";
import { resolveUserId, detectAuthProvider } from "../auth/identity";
import { HumanMessage } from "@langchain/core/messages";
import { getCompiledGraph } from "./graph";
import { markStreamActive, markStreamDone, query as dbQuery } from "../db/connection";
import { storage } from "../postgres-storage";
import { getMessageTypeStr, generateThreadTitleAsync, type GraphState } from "./copilot-shared";
import { MODEL_PRESETS, DEFAULT_MODEL_PRESET, AGENT_CONFIG } from "./config";
import type { ResponseBlock } from "@shared/schema";

function safeSend(ws: WebSocket, type: string, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, data }));
  }
}

async function handleCopilotConnection(ws: WebSocket, _req: IncomingMessage): Promise<void> {
  const wsResolvedUserId = resolveUserId(_req);
  let clientDisconnected = false;
  let pipelineRunning = false;
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  keepaliveTimer = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.ping();
    }
  }, 15_000);

  ws.on("close", () => {
    clientDisconnected = true;
    if (keepaliveTimer) clearInterval(keepaliveTimer);
  });

  ws.on("error", (err) => {
    console.error("[copilot-ws] WebSocket error:", err.message);
    clientDisconnected = true;
    if (keepaliveTimer) clearInterval(keepaliveTimer);
  });

  ws.on("message", async (rawData) => {
    let threadId: string;
    let message: string;
    let userContext: Record<string, unknown> | null;
    let userId: string;
    let modelPreset: string;

    try {
      const parsed = JSON.parse(rawData.toString());
      threadId = parsed.threadId;
      message = parsed.message;
      userContext = parsed.userContext || null;
      userId = wsResolvedUserId !== "anonymous" ? wsResolvedUserId : (parsed.userId || "anonymous");
      const rawPreset = parsed.modelPreset || DEFAULT_MODEL_PRESET;
      modelPreset = MODEL_PRESETS[rawPreset] ? rawPreset : DEFAULT_MODEL_PRESET;

      if (!threadId || !message || typeof message !== "string") {
        safeSend(ws, "error", { error: "Invalid request: threadId and message are required" });
        ws.close(1008);
        return;
      }
    } catch {
      safeSend(ws, "error", { error: "Invalid JSON message" });
      ws.close(1008);
      return;
    }

    // Authorization: verify thread belongs to this user (skip in local dev, fail open on DB error)
    if (detectAuthProvider() !== "none") {
      try {
        const ownerCheck = await dbQuery<{ user_id: string }>(
          `SELECT user_id FROM copilot_threads WHERE thread_id = $1`,
          [threadId]
        );
        if (ownerCheck.rows.length > 0 && ownerCheck.rows[0].user_id !== userId) {
          safeSend(ws, "error", { error: "Thread not found or access denied" });
          console.warn(`[copilot-ws] Ownership denied: thread=${threadId} requester=${userId}`);
          ws.close(1008);
          return;
        }
      } catch (authCheckErr) {
        console.warn("[copilot-ws] Ownership check failed (proceeding):", authCheckErr instanceof Error ? authCheckErr.message : authCheckErr);
      }
    }

    if (pipelineRunning) {
      safeSend(ws, "error", { error: "A request is already in progress. Please wait." });
      return;
    }
    pipelineRunning = true;
    markStreamActive();

    console.log(`[copilot-ws] Message received for thread ${threadId}: "${message.substring(0, 80)}"`);

    const runPipeline = async (attemptThreadId: string) => {
      console.log(`[copilot-ws] Compiling graph for thread ${attemptThreadId}...`);
      const graph = await getCompiledGraph();
      console.log(`[copilot-ws] Graph compiled, starting stream...`);

      const currentPage = (userContext as Record<string, unknown>)?.currentPage || null;
      const input = {
        messages: [new HumanMessage(message)],
        userContext: userContext || null,
        currentPage,
        threadId: attemptThreadId,
        userId,
        modelPreset,
      };

      const eventStream = graph.streamEvents(input, {
        configurable: { thread_id: attemptThreadId },
        version: "v2",
      });

      for await (const event of eventStream) {
        if (clientDisconnected) {
          console.log(`[copilot-ws] Breaking stream loop — client disconnected`);
          break;
        }
        if (event.event === "on_custom_event" && event.name === "agent_progress") {
          safeSend(ws, "progress", event.data);
        }
      }

      if (clientDisconnected) return null;

      console.log(`[copilot-ws] Stream complete, fetching final state...`);
      return graph.getState({ configurable: { thread_id: attemptThreadId } });
    };

    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

    try {
      const preview = message.substring(0, 100);
      await storage.updateThreadPreview(threadId, preview, userId);

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutTimer = setTimeout(() => {
          const mins = AGENT_CONFIG.pipelineTimeoutMs / 1000 / 60;
          console.error(`[copilot-ws] Pipeline TIMEOUT after ${mins}min for thread ${threadId}`);
          reject(new Error(`Analysis timed out after ${mins} minutes. Please try a simpler question.`));
        }, AGENT_CONFIG.pipelineTimeoutMs);
      });

      let finalState: GraphState | null | undefined;
      try {
        finalState = await Promise.race([runPipeline(threadId), timeoutPromise]);
      } catch (firstErr: unknown) {
        if (clientDisconnected) return;

        const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        console.error(`[copilot-ws] Pipeline error: ${errMsg}`);

        const isToolCallError = errMsg.includes("tool_call") ||
          (firstErr as Record<string, unknown>)?.lc_error_code === "INVALID_TOOL_RESULTS";

        if (isToolCallError) {
          console.warn("[copilot-ws] INVALID_TOOL_CALL_IDS error, retrying with fresh thread...");
          safeSend(ws, "progress", { step: "retry", message: "Retrying analysis..." });

          const retryThreadId = `${threadId}_retry_${Date.now()}`;
          finalState = await Promise.race([runPipeline(retryThreadId), timeoutPromise]);
        } else {
          throw firstErr;
        }
      }

      if (clientDisconnected) return;

      const responseBlocks = finalState?.values?.responseBlocks || null;

      let finalResponse = "";
      const msgs = finalState?.values?.messages || [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        const msg = msgs[i];
        const type = getMessageTypeStr(msg);
        if (type === "ai" && typeof msg.content === "string" && msg.content.length > 0) {
          finalResponse = msg.content;
          break;
        }
      }

      const messagePayload: { role: string; content: string; blocks?: ResponseBlock[] } = {
        role: "assistant",
        content: "",
      };

      if (responseBlocks && responseBlocks.length > 0) {
        messagePayload.blocks = responseBlocks;

        const textFromBlocks = responseBlocks
          .filter((b: ResponseBlock) => b.type === "text")
          .map((b: ResponseBlock) => ('content' in b ? b.content : "") || "")
          .join("\n\n");
        messagePayload.content = textFromBlocks || "Analysis complete.";
      } else {
        messagePayload.content = finalResponse || "I completed the analysis but couldn't format a response. Please try again.";
      }

      console.log(`[copilot-ws] Sending response for thread ${threadId} (${responseBlocks?.length || 0} blocks)`);
      safeSend(ws, "message", messagePayload);
      safeSend(ws, "done", { status: "complete" });

      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1000);
      }

      generateThreadTitleAsync(threadId, message, userId).catch((err) =>
        console.error("[copilot-ws] Async title generation failed:", err)
      );
    } catch (error: unknown) {
      console.error("[copilot-ws] Agent execution error:", error);
      const errorMessage = error instanceof Error ? error.message : "An error occurred during analysis";
      safeSend(ws, "error", { error: errorMessage });
      safeSend(ws, "done", { status: "error" });
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011);
      }
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      pipelineRunning = false;
      markStreamDone();
    }
  });
}

export function registerCopilotWs(httpServer: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url ?? "/", `http://${req.headers.host}`).pathname;
    if (pathname === "/api/copilot/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
  });

  wss.on("connection", handleCopilotConnection);

  console.log("[copilot-ws] WebSocket handler registered at /api/copilot/ws");
}
