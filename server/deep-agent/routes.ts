/**
 * Deep Agent WebSocket & REST Routes
 *
 * Context flow:
 * 1. Client sends { message, threadId, userId, userContext } via WebSocket
 * 2. User context injected as /context/*.md files; schema context + semantic dictionary injected via middleware
 * 3. schemaContextMiddleware injects live schema, stats, dictionary, and core skills into all agents
 * 4. Supervisor agent processes message, optionally launching subagents via "task" tool calls
 * 5. Stream events are serialized and forwarded to client in real-time
 * 6. After stream completes, agent.getState() retrieves final thread state
 * 7. Response extraction pipeline:
 *    a. extractStructuredResponse — checks state.values.structuredResponse
 *    b. detectClarification — pattern-matches for clarification questions
 *    c. tryParseStructuredFromContent — parses JSON from last AI message content
 *    d. text_fallback — raw text content as last resort
 * 7. Final response sent to client, then stream_end
 *
 * Debug endpoint: GET /api/deep-agent/thread/:threadId/state
 *   Returns sanitized summary (message count, per-role counts, todos, structuredResponse presence)
 */
import type { Express, Request, Response } from "express";
import type { Server, IncomingMessage } from "http";
import { resolveUserId, detectAuthProvider } from "../auth/identity";
import { WebSocketServer, WebSocket } from "ws";
import { v4 as uuidv4 } from "uuid";
import { getDeepAgent, createFileData, type DeepAgentInstance } from "./harness/agent";
import { KNOWN_SUBAGENT_NAMES, SUBAGENT_PARTIAL_TOKEN_MAP } from "./registry";
import { loadSkillFiles, loadSystemSkillFiles } from "./harness/middleware";
import { buildSkillDirectoryListing } from "./context/schema-context";
import { extractPartialResults, synthesizePartialResponse } from "./harness/salvage";
import { query as dbQuery, markStreamActive, markStreamDone } from "../db/connection";
import { DeepResponseSchema } from "./schemas/response";
import { getScorecards } from "./scorecards/scorecard-scanner";
import { getPrecomputedResult, triggerPrecompute } from "./scorecards/precompute-runner";
import {
  summarizeThreadState,
  extractStructuredResponse,
  tryParseStructuredFromContent,
  extractLastAIContent,
} from "./harness/response-utils";

const CHECKPOINT_OFFER_INTERVAL_MS = parseInt(process.env.DEEP_CHECKPOINT_OFFER_MS || "240000", 10);
const HARD_CEILING_MS = parseInt(process.env.DEEP_HARD_CEILING_MS || "600000", 10);
const SUBAGENT_TIMEOUT_MS = parseInt(process.env.DEEP_SUBAGENT_TIMEOUT_MS || "120000", 10);
const HEARTBEAT_INTERVAL_MS = parseInt(process.env.DEEP_HEARTBEAT_INTERVAL_MS || "10000", 10);

interface AgentRunnableConfig {
  configurable: { thread_id: string; user_id?: string };
  context?: Record<string, unknown>;
  streamMode?: string[];
  subgraphs?: boolean;
  signal?: AbortSignal;
  [key: string]: unknown;
}

export function registerDeepAgentWs(httpServer: Server): void {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  httpServer.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "", `http://${request.headers.host}`);
    if (url.pathname === "/api/deep-agent/ws") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", (ws: WebSocket, upgradeReq: IncomingMessage) => {
    const rawSocket = (ws as any)._socket;
    if (rawSocket && typeof rawSocket.setNoDelay === 'function') {
      rawSocket.setNoDelay(true);
    }
    const wsUserId = resolveUserId(upgradeReq);
    console.log(`[deep-agent-ws] Client connected (wsUserId=${wsUserId})`);

    let isStreaming = false;
    let activeAbortController: AbortController | null = null;
    let activeThreadId: string | null = null;
    let responseSent = false;
    let checkpointOfferHandle: ReturnType<typeof setTimeout> | null = null;
    let hardCeilingHandle: ReturnType<typeof setTimeout> | null = null;
    let activeAgent: DeepAgentInstance | null = null;
    let activeTaskCallsRef: Map<string, { subagentType: string; description: string; startTime: number }> | null = null;
    let activeMessage: string = "";
    let activeResolvedThreadId: string = "";
    let activeResolvedUserId: string = "";
    const slowNotifiedSubagents = new Set<string>();
    const completedSubagentNames = new Set<string>();

    function scheduleCheckpointOffer(): ReturnType<typeof setTimeout> {
      return setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN || responseSent) return;
        const pendingSubagents: string[] = [];
        if (activeTaskCallsRef) {
          for (const [, info] of activeTaskCallsRef) {
            pendingSubagents.push(info.subagentType);
          }
        }
        ws.send(JSON.stringify({
          type: "checkpoint_offer",
          elapsed: Date.now() - (checkpointStartTime || Date.now()),
          completedSubagents: [...completedSubagentNames],
          pendingSubagents,
          threadId: activeThreadId,
        }));
        console.log(`[deep-agent-ws] Checkpoint offer sent — completed: [${[...completedSubagentNames].join(", ")}], pending: [${pendingSubagents.join(", ")}]`);
      }, CHECKPOINT_OFFER_INTERVAL_MS);
    }

    let checkpointStartTime: number = 0;

    async function runSalvageFlow() {
      if (responseSent) return;
      responseSent = true;
      try {
        let salvageResponseData: Record<string, unknown> | null = null;
        if (activeAgent && activeResolvedThreadId) {
          const finalState = await activeAgent.getState({
            configurable: { thread_id: activeResolvedThreadId, user_id: activeResolvedUserId },
          } as AgentRunnableConfig);
          const partial = extractPartialResults(finalState);
          const synthesized = await synthesizePartialResponse(partial.question, partial.completed, partial.incomplete);
          salvageResponseData = synthesized as Record<string, unknown>;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "response",
              partial: true,
              threadId: activeResolvedThreadId,
              data: synthesized,
            }));
            ws.send(JSON.stringify({ type: "stream_end", threadId: activeResolvedThreadId }));
          }
          console.log(`[deep-agent-ws] Salvage flow completed — ${partial.completed.length} completed, ${partial.incomplete.length} incomplete`);
        } else {
          salvageResponseData = {
            summary: "The investigation was interrupted before results could be gathered.",
            blocks: null,
            confidence: "low",
            followUpQuestions: ["Can you retry the analysis?"],
          };
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "response",
              partial: true,
              threadId: activeThreadId,
              data: salvageResponseData,
            }));
            ws.send(JSON.stringify({ type: "stream_end", threadId: activeThreadId }));
          }
        }

        try {
          const title = activeMessage.length > 100 ? activeMessage.substring(0, 100) + "..." : activeMessage;
          const turnMessages = JSON.stringify([
            { id: `user-${Date.now()}`, role: "user", content: activeMessage, timestamp: new Date().toISOString() },
            { id: `assistant-${Date.now() + 1}`, role: "assistant", content: (salvageResponseData?.summary as string) || "The investigation was interrupted.", blocks: (salvageResponseData?.blocks as unknown) || null, confidence: (salvageResponseData?.confidence as string) || "low", followUpQuestions: (salvageResponseData?.followUpQuestions as unknown) || ["Can you retry the analysis?"], partial: true, timestamp: new Date().toISOString() },
          ]);
          await dbQuery(
            `INSERT INTO deep_agent_threads (thread_id, user_id, title, messages, created_at, updated_at)
             VALUES ($1, $2, $3, $4::jsonb, NOW(), NOW())
             ON CONFLICT (thread_id) DO UPDATE SET
               messages = COALESCE(deep_agent_threads.messages, '[]'::jsonb) || $4::jsonb,
               updated_at = NOW()`,
            [activeResolvedThreadId, activeResolvedUserId, title, turnMessages]
          );
        } catch (threadErr) {
          console.warn("[deep-agent-ws] Failed to persist thread record after salvage:", threadErr);
        }
      } catch (salvageErr) {
        console.error("[deep-agent-ws] Salvage flow failed:", salvageErr);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "timeout", threadId: activeThreadId }));
          ws.send(JSON.stringify({ type: "stream_end", threadId: activeThreadId }));
        }
      }
    }

    const keepalive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ping" }));
      }
    }, 15000);

    ws.on("message", async (data: Buffer) => {
      let parsed: {
        type?: string;
        message?: string;
        threadId?: string;
        userId?: string;
        userContext?: Record<string, unknown>;
        reasoningEffort?: "low" | "medium" | "high";
      };

      try {
        parsed = JSON.parse(data.toString());
      } catch {
        ws.send(JSON.stringify({ type: "error", error: "Invalid JSON" }));
        return;
      }

      if (parsed.type === "cancel") {
        if (activeAbortController) {
          activeAbortController.abort();
          ws.send(JSON.stringify({ type: "cancelled", threadId: activeThreadId }));
          console.log("[deep-agent-ws] Client requested cancellation");
        }
        return;
      }

      if (parsed.type === "continue") {
        if (!isStreaming) {
          console.log("[deep-agent-ws] Ignoring continue — no active stream");
          return;
        }
        if (checkpointOfferHandle) {
          clearTimeout(checkpointOfferHandle);
        }
        checkpointOfferHandle = scheduleCheckpointOffer();
        console.log("[deep-agent-ws] Client chose to continue investigation");
        return;
      }

      if (parsed.type === "synthesize_partial") {
        if (!isStreaming || responseSent) {
          console.log("[deep-agent-ws] Ignoring synthesize_partial — no active stream or response already sent");
          return;
        }
        if (activeAbortController) {
          activeAbortController.abort();
        }
        console.log("[deep-agent-ws] Client requested partial results synthesis");
        await runSalvageFlow();
        return;
      }

      const { message, threadId, userId, userContext, reasoningEffort } = parsed;
      if (!message) {
        ws.send(JSON.stringify({ type: "error", error: "No message provided" }));
        return;
      }

      if (isStreaming) {
        ws.send(JSON.stringify({
          type: "error",
          error: "Investigation already in progress. Wait for the current analysis to complete or cancel it.",
        }));
        return;
      }

      const resolvedThreadId = threadId || uuidv4();
      const resolvedUserId = wsUserId !== "anonymous" ? wsUserId : (userId || "anonymous");

      // Authorization: verify thread belongs to this user (skip in local dev, fail open on DB error)
      if (threadId && detectAuthProvider() !== "none") {
        try {
          const ownerCheck = await dbQuery<{ user_id: string }>(
            `SELECT user_id FROM deep_agent_threads WHERE thread_id = $1`,
            [threadId]
          );
          if (ownerCheck.rows.length > 0 && ownerCheck.rows[0].user_id !== resolvedUserId) {
            ws.send(JSON.stringify({ type: "error", error: "Thread not found or access denied" }));
            console.warn(`[deep-agent-ws] Ownership denied: thread=${threadId} owner=${ownerCheck.rows[0].user_id} requester=${resolvedUserId}`);
            return;
          }
        } catch (authCheckErr) {
          console.warn("[deep-agent-ws] Ownership check failed (proceeding):", authCheckErr instanceof Error ? authCheckErr.message : authCheckErr);
        }
      }

      const abortController = new AbortController();
      activeAbortController = abortController;
      activeThreadId = resolvedThreadId;
      isStreaming = true;
      responseSent = false;
      activeAgent = null;
      activeTaskCallsRef = null;
      markStreamActive();

      let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

      try {
        const validEffort = reasoningEffort && ["low", "medium", "high"].includes(reasoningEffort)
          ? reasoningEffort
          : undefined;
        const agent = await getDeepAgent(validEffort ? { reasoningEffort: validEffort } : undefined);

        const { files: userSkillFiles, userSkillMeta } = await loadSkillFiles(resolvedUserId);
        const systemSkillFiles = loadSystemSkillFiles();
        const skillDirectoryContent = buildSkillDirectoryListing(userSkillMeta);
        const files: Record<string, any> = {};
        for (const [path, content] of Object.entries({ ...systemSkillFiles, ...userSkillFiles })) {
          files[path] = createFileData(content);
        }
        files["/context/skills-directory.md"] = createFileData(skillDirectoryContent);

        ws.send(
          JSON.stringify({
            type: "stream_start",
            threadId: resolvedThreadId,
          })
        );

        const systemSkillNames = Object.keys(systemSkillFiles).map(p => p.split("/")[2] || "");
        ws.send(JSON.stringify({
          type: "skills_loaded",
          systemSkills: systemSkillNames,
          userSkills: userSkillMeta.map(s => s.name),
        }));
        console.log(`[deep-agent-ws] Skills loaded: ${systemSkillNames.length} system, ${userSkillMeta.length} user`);

        const context = {
          userId: resolvedUserId,
          selectedDay: userContext?.selectedDay as string | undefined,
          selectedStation: userContext?.selectedStation as string | undefined,
          selectedType: userContext?.selectedType as string | undefined,
          selectedHour: userContext?.selectedHour as number | undefined,
          currentPage: userContext?.currentPage as string | undefined,
          language: userContext?.language as string | undefined,
          reasoningEffort: validEffort,
          _userSkillMeta: userSkillMeta,
        };

        const stream = await agent.stream(
          {
            messages: [{ role: "user", content: message }],
            ...(Object.keys(files).length > 0 ? { files } : {}),
          },
          {
            configurable: { thread_id: resolvedThreadId, user_id: resolvedUserId },
            context,
            streamMode: ["updates", "messages", "custom"],
            subgraphs: true,
            signal: abortController.signal,
          } as AgentRunnableConfig
        );

        const activeTaskCalls = new Map<string, { subagentType: string; description: string; startTime: number }>();
        const streamStats = { total: 0, types: {} as Record<string, number>, startTime: Date.now() };

        // Chunk throttling: accumulate tiny message chunks and flush every 150ms
        const CHUNK_FLUSH_INTERVAL = 150;
        let chunkBuffer = { content: "", source: "", node: "", activeSubagent: "" };
        let chunkFlushTimer: ReturnType<typeof setTimeout> | null = null;
        const flushChunkBuffer = () => {
          if (chunkFlushTimer) { clearTimeout(chunkFlushTimer); chunkFlushTimer = null; }
          if (chunkBuffer.content && ws.readyState === WebSocket.OPEN) {
            const merged: Record<string, unknown> = {
              type: "messages",
              source: chunkBuffer.source,
              node: chunkBuffer.node,
              messages: [{ role: "assistant", content: chunkBuffer.content, isChunk: true }],
            };
            if (chunkBuffer.activeSubagent) merged.activeSubagent = chunkBuffer.activeSubagent;
            ws.send(JSON.stringify(merged));
          }
          chunkBuffer = { content: "", source: "", node: "", activeSubagent: "" };
        };

        activeAgent = agent;
        activeTaskCallsRef = activeTaskCalls;
        activeMessage = message;
        activeResolvedThreadId = resolvedThreadId;
        activeResolvedUserId = resolvedUserId;
        checkpointStartTime = Date.now();
        slowNotifiedSubagents.clear();
        completedSubagentNames.clear();

        checkpointOfferHandle = scheduleCheckpointOffer();
        hardCeilingHandle = setTimeout(async () => {
          console.log(`[deep-agent-ws] Hard ceiling reached (${HARD_CEILING_MS}ms) for thread=${resolvedThreadId}`);
          if (!responseSent) {
            abortController.abort();
            await runSalvageFlow();
          }
        }, HARD_CEILING_MS);

        heartbeatInterval = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const elapsed = Date.now() - streamStats.startTime;
          const activeAgents = Array.from(activeTaskCalls.values()).map((tc) => tc.subagentType);
          const heartbeatAgent = activeAgents.length > 0 ? activeAgents[activeAgents.length - 1] : "supervisor";
          ws.send(JSON.stringify({ type: "heartbeat", elapsed, agent: heartbeatAgent }));
        }, HEARTBEAT_INTERVAL_MS);

        for await (const event of stream) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (abortController.signal.aborted) break;
          streamStats.total++;

          for (const [tcId, info] of activeTaskCalls) {
            const subagentElapsed = Date.now() - info.startTime;
            if (subagentElapsed > SUBAGENT_TIMEOUT_MS && !slowNotifiedSubagents.has(tcId)) {
              slowNotifiedSubagents.add(tcId);
              console.warn(`[deep-ws] ⚠ SUBAGENT_SLOW ${info.subagentType} after ${(subagentElapsed / 1000).toFixed(1)}s (threshold: ${SUBAGENT_TIMEOUT_MS / 1000}s)`);
              ws.send(JSON.stringify({
                type: "subagent_slow",
                subagentType: info.subagentType,
                toolCallId: tcId,
                elapsed: parseFloat((subagentElapsed / 1000).toFixed(1)),
                threshold: SUBAGENT_TIMEOUT_MS / 1000,
              }));
            }
          }

          try {
            const serialized = serializeStreamEvent(event);
            if (!serialized) continue;

            for (const msg of serialized) {
              const t = msg.type as string;
              streamStats.types[t] = (streamStats.types[t] || 0) + 1;

              if (t === "messages") {
                const messages = msg.messages as Record<string, unknown>[];
                if (messages) {
                  for (const m of messages) {
                    const toolCalls = m.tool_calls as Record<string, unknown>[] | undefined;
                    if (toolCalls && Array.isArray(toolCalls)) {
                      for (const tc of toolCalls) {
                        if (tc.name === "task" && tc.id && !activeTaskCalls.has(tc.id as string)) {
                          let args: Record<string, unknown> = {};
                          try { args = typeof tc.args === "string" ? JSON.parse(tc.args) : (tc.args as Record<string, unknown>) || {}; } catch {}
                          const info = {
                            subagentType: (args.subagent_type as string) || "general-purpose",
                            description: (args.description as string) || "",
                            startTime: Date.now(),
                          };
                          activeTaskCalls.set(tc.id as string, info);
                          ws.send(JSON.stringify({ type: "subagent_start", subagentType: info.subagentType, description: info.description, toolCallId: tc.id }));
                          console.log(`[deep-ws] ◆ SUBAGENT_LAUNCH ${info.subagentType} "${info.description.substring(0, 60)}"`);
                        }
                      }
                    }
                    const tcId = m.tool_call_id as string | undefined;
                    if (tcId && activeTaskCalls.has(tcId)) {
                      const info = activeTaskCalls.get(tcId)!;
                      const el = ((Date.now() - info.startTime) / 1000).toFixed(1);
                      ws.send(JSON.stringify({ type: "subagent_end", subagentType: info.subagentType, toolCallId: tcId, elapsed: parseFloat(el) }));
                      completedSubagentNames.add(info.subagentType);
                      activeTaskCalls.delete(tcId);
                      console.log(`[deep-ws] ◆ SUBAGENT_DONE ${info.subagentType} ${el}s`);
                    }
                  }
                }
              }

              if (t === "tool_start" && msg.toolName === "task" && msg.toolCallId) {
                const id = msg.toolCallId as string;
                if (!activeTaskCalls.has(id) && msg.args) {
                  let args: Record<string, unknown> = {};
                  try { args = typeof msg.args === "string" ? JSON.parse(msg.args as string) : (msg.args as Record<string, unknown>) || {}; } catch {}
                  if (args.subagent_type) {
                    const info = { subagentType: args.subagent_type as string, description: (args.description as string) || "", startTime: Date.now() };
                    activeTaskCalls.set(id, info);
                    ws.send(JSON.stringify({ type: "subagent_start", subagentType: info.subagentType, description: info.description, toolCallId: id }));
                    console.log(`[deep-ws] ◆ SUBAGENT_LAUNCH ${info.subagentType} "${info.description.substring(0, 60)}"`);
                  }
                }
              }

              if (t === "tool_end" && msg.toolCallId) {
                const id = msg.toolCallId as string;
                if (activeTaskCalls.has(id)) {
                  const info = activeTaskCalls.get(id)!;
                  const el = ((Date.now() - info.startTime) / 1000).toFixed(1);
                  ws.send(JSON.stringify({ type: "subagent_end", subagentType: info.subagentType, toolCallId: id, elapsed: parseFloat(el) }));
                  completedSubagentNames.add(info.subagentType);
                  activeTaskCalls.delete(id);
                  console.log(`[deep-ws] ◆ SUBAGENT_DONE ${info.subagentType} ${el}s`);
                }
              }

              if (t === "messages" && activeTaskCalls.size > 0) {
                const active = Array.from(activeTaskCalls.values());
                msg.activeSubagent = active[active.length - 1].subagentType;
              }

              logStreamEvent(msg);

              // Chunk throttling: buffer tiny message chunks, send everything else immediately
              const msgs = msg.messages as Record<string, unknown>[] | undefined;
              const isChunkOnly = t === "messages" && msgs?.length === 1 && msgs[0].isChunk === true && typeof msgs[0].content === "string";
              if (isChunkOnly) {
                const chunkContent = msgs![0].content as string;
                const subagent = (msg.activeSubagent as string) || "";
                // If subagent changed, flush the old buffer first
                if (chunkBuffer.content && chunkBuffer.activeSubagent !== subagent) {
                  flushChunkBuffer();
                }
                chunkBuffer.content += chunkContent;
                chunkBuffer.source = (msg.source as string) || "";
                chunkBuffer.node = (msg.node as string) || "";
                chunkBuffer.activeSubagent = subagent;
                if (!chunkFlushTimer) {
                  chunkFlushTimer = setTimeout(flushChunkBuffer, CHUNK_FLUSH_INTERVAL);
                }
              } else {
                // Non-chunk event: flush pending chunks first, then send immediately
                flushChunkBuffer();
                ws.send(JSON.stringify(msg));
              }
            }
          } catch (serErr) {
            console.warn("[deep-ws] Serialize error:", serErr);
          }
        }

        // Flush any remaining buffered chunks at stream end
        flushChunkBuffer();
        if (chunkFlushTimer) { clearTimeout(chunkFlushTimer); chunkFlushTimer = null; }

        const streamElapsed = ((Date.now() - streamStats.startTime) / 1000).toFixed(1);
        console.log(`[deep-ws] ■ STREAM_END ${streamStats.total} raw events in ${streamElapsed}s — ${JSON.stringify(streamStats.types)}`);

        if (!abortController.signal.aborted && !responseSent) {
          responseSent = true;
          const finalState = await agent.getState({
            configurable: { thread_id: resolvedThreadId, user_id: resolvedUserId },
          } as AgentRunnableConfig);

          const ctxSummary = summarizeThreadState(finalState);
          console.log(`[deep-ws] CONTEXT thread=${resolvedThreadId} messages=${ctxSummary.messageCount} roles=[user:${ctxSummary.roleCounts.user},ai:${ctxSummary.roleCounts.ai},tool:${ctxSummary.roleCounts.tool}] todos=${ctxSummary.todosCount}`);

          const structuredResponse = extractStructuredResponse(finalState);
          const lastContent = extractLastAIContent(finalState);

          let responsePath: string;
          let responseContentLength: number;

          if (structuredResponse) {
            responsePath = "structured";
            responseContentLength = JSON.stringify(structuredResponse).length;
            ws.send(
              JSON.stringify({
                type: "response",
                threadId: resolvedThreadId,
                data: structuredResponse,
              })
            );
          } else {
            const clarification = detectClarification(lastContent || "");
            if (clarification) {
              responsePath = "clarification";
              responseContentLength = (lastContent || "").length;
              ws.send(
                JSON.stringify({
                  type: "clarification",
                  threadId: resolvedThreadId,
                  ...clarification,
                })
              );
            } else {
              const parsedFromContent = tryParseStructuredFromContent(lastContent);
              if (parsedFromContent) {
                responsePath = "parsed_json";
                responseContentLength = (lastContent || "").length;
                ws.send(
                  JSON.stringify({
                    type: "response",
                    threadId: resolvedThreadId,
                    data: parsedFromContent,
                  })
                );
              } else {
                responsePath = "text_fallback";
                responseContentLength = (lastContent || "Analysis complete.").length;
                ws.send(
                  JSON.stringify({
                    type: "text_fallback",
                    threadId: resolvedThreadId,
                    content: lastContent || "Analysis complete.",
                  })
                );
              }
            }
          }

          console.log(`[deep-ws] RESPONSE_PATH: ${responsePath} content=${responseContentLength}chars`);
          ws.send(JSON.stringify({ type: "stream_end", threadId: resolvedThreadId }));

          try {
            const title = message.length > 100 ? message.substring(0, 100) + "..." : message;
            if (responsePath !== "clarification") {
              const finalData = (structuredResponse || tryParseStructuredFromContent(lastContent)) as Record<string, unknown> | null;
              const turnMessages = JSON.stringify([
                { id: `user-${Date.now()}`, role: "user", content: message, timestamp: new Date().toISOString() },
                { id: `assistant-${Date.now() + 1}`, role: "assistant", content: (finalData?.summary as string) || lastContent || "Analysis complete.", blocks: (finalData?.blocks as unknown) || null, confidence: (finalData?.confidence as string) || null, followUpQuestions: (finalData?.followUpQuestions as unknown) || null, partial: false, timestamp: new Date().toISOString() },
              ]);
              await dbQuery(
                `INSERT INTO deep_agent_threads (thread_id, user_id, title, messages, created_at, updated_at)
                 VALUES ($1, $2, $3, $4::jsonb, NOW(), NOW())
                 ON CONFLICT (thread_id) DO UPDATE SET
                   messages = COALESCE(deep_agent_threads.messages, '[]'::jsonb) || $4::jsonb,
                   updated_at = NOW()`,
                [resolvedThreadId, resolvedUserId, title, turnMessages]
              );
            } else {
              await dbQuery(
                `INSERT INTO deep_agent_threads (thread_id, user_id, title, created_at, updated_at)
                 VALUES ($1, $2, $3, NOW(), NOW())
                 ON CONFLICT (thread_id) DO UPDATE SET updated_at = NOW()`,
                [resolvedThreadId, resolvedUserId, title]
              );
            }
          } catch (threadErr) {
            console.warn("[deep-agent-ws] Failed to persist thread record:", threadErr);
          }
        }
      } catch (err) {
        if (abortController.signal.aborted) {
          console.log("[deep-agent-ws] Stream aborted (timeout or cancel)");
        } else {
          console.error("[deep-agent-ws] Stream error:", err);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "error",
                error: err instanceof Error ? err.message : "Stream failed",
              })
            );
          }
        }
      } finally {
        if (checkpointOfferHandle) clearTimeout(checkpointOfferHandle);
        if (hardCeilingHandle) clearTimeout(hardCeilingHandle);
        if (heartbeatInterval) clearInterval(heartbeatInterval);
        isStreaming = false;
        activeAbortController = null;
        activeThreadId = null;
        markStreamDone();
      }
    });

    ws.on("close", () => {
      clearInterval(keepalive);
      if (checkpointOfferHandle) clearTimeout(checkpointOfferHandle);
      if (hardCeilingHandle) clearTimeout(hardCeilingHandle);
      if (activeAbortController) {
        activeAbortController.abort();
      }
      console.log("[deep-agent-ws] Client disconnected");
    });

    ws.on("error", (err) => {
      clearInterval(keepalive);
      if (activeAbortController) {
        activeAbortController.abort();
      }
      console.error("[deep-agent-ws] WebSocket error:", err);
    });
  });

  console.log("[deep-agent] WebSocket handler registered at /api/deep-agent/ws");
}

const KNOWN_SUBAGENTS = KNOWN_SUBAGENT_NAMES;

const SUBAGENT_PARTIAL_TOKENS = SUBAGENT_PARTIAL_TOKEN_MAP;

function extractAgentFromNamespace(ns: string): string | undefined {
  const parts = ns.split(/[:./]/);
  for (const part of parts) {
    if (KNOWN_SUBAGENTS.includes(part)) return part;
  }
  const nsLower = ns.toLowerCase();
  for (const agent of KNOWN_SUBAGENTS) {
    if (nsLower.includes(agent.toLowerCase())) return agent;
  }
  for (const [token, agent] of Object.entries(SUBAGENT_PARTIAL_TOKENS)) {
    if (nsLower.includes(token)) return agent;
  }
  return undefined;
}

function serializeStreamEvent(event: unknown): Record<string, unknown>[] | null {
  if (!event || typeof event !== "object") return null;

  let ns = "";
  let mode = "";
  let data: unknown = null;

  if (Array.isArray(event) && event.length === 3) {
    const [namespace, m, d] = event;
    ns = Array.isArray(namespace) ? namespace.join(":") : String(namespace || "");
    mode = m as string;
    data = d;
  } else if (Array.isArray(event) && event.length === 2) {
    const [namespace, payload] = event;
    ns = Array.isArray(namespace) ? namespace.join(":") : String(namespace || "");

    if (Array.isArray(payload) && payload.length === 2) {
      mode = payload[0] as string;
      data = payload[1];
    } else if (typeof payload === "object" && payload !== null) {
      mode = "updates";
      data = payload;
    }
  }

  if (!mode || data === null) {
    return null;
  }

  let results: Record<string, unknown>[] | null = null;
  if (mode === "updates") results = serializeUpdates(ns, data);
  else if (mode === "messages") results = serializeMessages(ns, data);
  else if (mode === "custom") results = serializeCustom(ns, data);

  if (results) {
    const agent = extractAgentFromNamespace(ns);
    if (agent) {
      for (const r of results) {
        r.agent = agent;
      }
    }
  }

  return results;
}

function serializeUpdates(
  ns: string,
  data: unknown
): Record<string, unknown>[] | null {
  if (!data || typeof data !== "object") return null;
  const results: Record<string, unknown>[] = [];
  const dataObj = data as Record<string, unknown>;

  if (Array.isArray(dataObj.todos)) {
    results.push({ type: "todos_update", source: ns, node: "__top__", todos: dataObj.todos });
  }

  const entries = Object.entries(dataObj);

  for (const [nodeName, nodeData] of entries) {
    if (nodeName === "todos") continue;
    if (typeof nodeData !== "object" || nodeData === null) continue;
    const nd = nodeData as Record<string, unknown>;

    if (nd.messages && Array.isArray(nd.messages)) {
      results.push({
        type: "messages",
        source: ns,
        node: nodeName,
        messages: sanitizeMessages(nd.messages),
      });
    }

    let foundTodos = false;
    if (nd.todos && Array.isArray(nd.todos)) {
      results.push({ type: "todos_update", source: ns, node: nodeName, todos: nd.todos });
      foundTodos = true;
    }

    for (const val of Object.values(nd)) {
      if (val && typeof val === "object" && !Array.isArray(val)) {
        const nested = val as Record<string, unknown>;
        if (Array.isArray(nested.todos)) {
          results.push({ type: "todos_update", source: ns, node: nodeName, todos: nested.todos });
          foundTodos = true;
        }
      }
    }

    if (!nd.messages && !foundTodos) {
      results.push({
        type: "update",
        source: ns,
        node: nodeName,
        data: safeSerialize(nodeData),
      });
    }
  }

  return results.length > 0 ? results : null;
}

function serializeMessages(
  ns: string,
  data: unknown
): Record<string, unknown>[] | null {
  if (!data) return null;
  const msgArray = Array.isArray(data) ? data : [data];
  const results: Record<string, unknown>[] = [];

  for (const chunk of msgArray) {
    if (!chunk || typeof chunk !== "object") continue;

    const msg = chunk as Record<string, unknown>;
    const kwargs = (msg.kwargs || msg) as Record<string, unknown>;
    const content = kwargs.content;
    const toolCallChunks = kwargs.tool_call_chunks as unknown[] | undefined;
    const toolCalls = kwargs.tool_calls as unknown[] | undefined;
    const toolCallId = kwargs.tool_call_id as string | undefined;
    const msgName = kwargs.name as string | undefined;
    const msgType = msg.type || kwargs.type || "";
    const msgId = (msg.id || kwargs.id) as string[] | string | undefined;

    const idStr = Array.isArray(msgId) ? msgId.join(".") : (msgId || "");
    const isAI = idStr.includes("AIMessageChunk") || idStr.includes("AIMessage") ||
                 msgType === "constructor" || msgType === "ai";
    const isTool = idStr.includes("ToolMessage") || msgType === "tool";

    let emittedReasoningFromContent = false;
    if (isAI && content) {
      if (typeof content === "string" && content.length > 0) {
        results.push({
          type: "messages",
          source: ns,
          node: "agent",
          messages: [{
            role: "assistant",
            content: content.substring(0, 200),
            isChunk: true,
          }],
        });
      } else if (Array.isArray(content)) {
        for (const part of content) {
          if (!part || typeof part !== "object") continue;
          const p = part as Record<string, unknown>;
          if (p.type === "reasoning" && typeof p.reasoning === "string" && p.reasoning.length > 0) {
            results.push({
              type: "reasoning",
              source: ns,
              content: p.reasoning,
            });
            emittedReasoningFromContent = true;
          } else if (p.type === "text" && typeof p.text === "string" && p.text.length > 0) {
            results.push({
              type: "messages",
              source: ns,
              node: "agent",
              messages: [{
                role: "assistant",
                content: (p.text as string).substring(0, 200),
                isChunk: true,
              }],
            });
          }
        }
      }
    }

    if (!emittedReasoningFromContent && isAI) {
      const additionalKwargs = kwargs.additional_kwargs as Record<string, unknown> | undefined;
      let emittedFromAdditionalKwargs = false;
      if (additionalKwargs?.reasoning) {
        const r = additionalKwargs.reasoning as Record<string, unknown>;
        const summaryParts = r.summary as { text?: string }[] | undefined;
        if (Array.isArray(summaryParts)) {
          const text = summaryParts.map(s => s.text || "").filter(Boolean).join("");
          if (text) {
            results.push({ type: "reasoning", source: ns, content: text });
            emittedFromAdditionalKwargs = true;
          }
        }
      }

      if (!emittedFromAdditionalKwargs && extractAgentFromNamespace(ns)) {
        const textContent = typeof content === "string" && content.length > 0
          ? content
          : Array.isArray(content)
            ? (content as Record<string, unknown>[])
                .filter((p) => p.type === "text" && typeof p.text === "string" && (p.text as string).length > 0)
                .map((p) => p.text as string)
                .join("")
            : "";
        if (textContent) {
          results.push({ type: "reasoning", source: ns, content: textContent });
        }
      }
    }

    const emittedToolCallIds = new Set<string>();
    if (isAI && toolCallChunks && Array.isArray(toolCallChunks) && toolCallChunks.length > 0) {
      for (const chunk of toolCallChunks as Record<string, unknown>[]) {
        if (chunk.name && chunk.id) {
          emittedToolCallIds.add(chunk.id as string);
          results.push({
            type: "tool_start",
            source: ns,
            node: "agent",
            toolName: chunk.name,
            toolCallId: chunk.id,
            args: chunk.args || "",
          });
        }
      }
    }

    if (isAI && toolCalls && Array.isArray(toolCalls) && toolCalls.length > 0) {
      for (const tc of toolCalls) {
        const call = tc as Record<string, unknown>;
        if (call.name && call.id && !emittedToolCallIds.has(call.id as string)) {
          results.push({
            type: "tool_start",
            source: ns,
            node: "agent",
            toolName: call.name,
            toolCallId: call.id,
            args: call.args,
          });
        }
      }
    }

    if (isTool && toolCallId) {
      results.push({
        type: "tool_end",
        source: ns,
        node: "agent",
        toolName: msgName || "tool",
        toolCallId,
        content: typeof content === "string" ? content.substring(0, 500) : "",
      });
    }
  }

  return results.length > 0 ? results : null;
}

function serializeCustom(
  ns: string,
  data: unknown
): Record<string, unknown>[] | null {
  if (!data || typeof data !== "object") return null;
  return [{
    type: "custom_event",
    source: ns,
    data: safeSerialize(data),
  }];
}

function sanitizeMessages(messages: unknown[]): unknown[] {
  return messages.map((msg) => {
    if (typeof msg !== "object" || msg === null) return msg;
    const m = msg as Record<string, unknown>;
    const kwargs = (m.kwargs || m) as Record<string, unknown>;
    return {
      role: kwargs.role || m.role || m.type || "unknown",
      content:
        typeof kwargs.content === "string"
          ? kwargs.content.substring(0, 5000)
          : typeof m.content === "string"
            ? m.content.substring(0, 5000)
            : m.content,
      name: kwargs.name || m.name,
      tool_calls: kwargs.tool_calls || m.tool_calls,
      tool_call_id: kwargs.tool_call_id || m.tool_call_id,
    };
  });
}

function safeSerialize(obj: unknown): unknown {
  try {
    const str = JSON.stringify(obj);
    if (str.length > 10000) {
      return { _truncated: true, preview: str.substring(0, 2000) };
    }
    return JSON.parse(str);
  } catch {
    return { _error: "Non-serializable data" };
  }
}

function logStreamEvent(msg: Record<string, unknown>): void {
  const t = msg.type as string;
  const agentTag = msg.agent ? ` [${msg.agent}]` : "";
  switch (t) {
    case "messages": {
      const msgs = msg.messages as Record<string, unknown>[];
      const chunk = msgs?.[0];
      const len = chunk?.content ? String(chunk.content).length : 0;
      if (chunk?.isChunk && len < 50) break; // skip logging tiny chunks to reduce spam
      const tag = chunk?.isChunk ? " chunk" : "";
      const sub = msg.activeSubagent ? ` sub=${msg.activeSubagent}` : "";
      console.log(`[deep-ws] ▸ messages${agentTag} node=${msg.node}${tag}${sub} ${len}chars`);
      break;
    }
    case "tool_start": {
      const argsPreview = msg.args ? ` args=${JSON.stringify(msg.args).substring(0, 60)}` : "";
      console.log(`[deep-ws] ▸ tool_start${agentTag} name=${msg.toolName}${argsPreview}`);
      break;
    }
    case "tool_end":
      console.log(`[deep-ws] ▸ tool_end${agentTag} name=${msg.toolName} ${(msg.content as string || "").length}chars`);
      break;
    case "todos_update": {
      const todos = msg.todos as { content?: string; text?: string; status?: string }[];
      if (Array.isArray(todos)) {
        const summary = todos.map((td) => {
          const icon = td.status === "completed" ? "✓" : td.status === "in_progress" ? "●" : "○";
          const label = (td.content || td.text || "").substring(0, 40);
          return `${icon} ${label}`;
        }).join(", ");
        console.log(`[deep-ws] ◆ TODOS ${todos.length} steps [${summary}]`);
      }
      break;
    }
    case "reasoning": {
      const rc = msg.content as string || "";
      console.log(`[deep-ws] ▸ reasoning ${rc.length}chars "${rc.substring(0, 60)}..."`);
      break;
    }
    case "custom_event":
      console.log(`[deep-ws] ▸ custom ${JSON.stringify(msg.data).substring(0, 80)}`);
      break;
    case "update":
      console.log(`[deep-ws] ▸ update node=${msg.node}`);
      break;
  }
}

function detectClarification(content: string): {
  question: string;
  options: string[];
  allowFreeText: boolean;
  allowSkip: boolean;
} | null {
  if (!content || typeof content !== "string") return null;

  const clarificationPatterns = [
    /could you (?:please )?(?:clarify|specify|tell me|let me know)/i,
    /which (?:one|of the following|option)/i,
    /do you mean/i,
    /did you mean/i,
    /please (?:choose|select|pick)/i,
    /would you like (?:me to|to)/i,
    /are you (?:referring to|asking about|interested in)/i,
    /can you (?:clarify|specify)/i,
    /I need (?:more information|clarification|to know)/i,
    /here are (?:some|the) options/i,
    /the following options/i,
  ];

  const isClarification = clarificationPatterns.some((p) => p.test(content));
  if (!isClarification) return null;

  const lines = content.split("\n").map((l) => l.trim()).filter(Boolean);
  const options: string[] = [];

  for (const line of lines) {
    const numbered = line.match(/^(?:\d+[\.\)]\s*|-\s*|\*\s*|•\s*)(.+)/);
    if (numbered) {
      const opt = numbered[1].trim();
      if (opt.length > 2 && opt.length < 200) {
        options.push(opt);
      }
    }
  }

  let question = lines[0] || content.substring(0, 200);
  if (question.match(/^(?:\d+[\.\)]\s*|-\s*|\*\s*|•\s*)/)) {
    question = content.split("\n").find((l) => l.trim() && !l.trim().match(/^(?:\d+[\.\)]\s*|-\s*|\*\s*|•\s*)/)) || question;
  }

  if (options.length === 0) return null;

  return {
    question: question.trim(),
    options: options.slice(0, 10),
    allowFreeText: true,
    allowSkip: true,
  };
}

export function registerDeepAgentRoutes(app: Express): void {

  app.post("/api/deep-agent/threads", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const threadId = uuidv4();
    const title = (req.body?.title as string) || "New Investigation";
    try {
      await dbQuery(
        `INSERT INTO deep_agent_threads (thread_id, user_id, title, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [threadId, userId, title]
      );
      res.json({ threadId, title });
    } catch (err) {
      console.error("[deep-agent] Thread create error:", err);
      res.status(500).json({ error: "Failed to create thread" });
    }
  });

  app.get("/api/deep-agent/threads", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
    const cursor = req.query.cursor as string | undefined;
    try {
      const params: (string | number)[] = [userId, limit + 1];
      let sql = `SELECT thread_id, title, created_at, updated_at,
                        jsonb_array_length(COALESCE(messages, '[]'::jsonb)) as message_count
                 FROM deep_agent_threads
                 WHERE user_id = $1
                   AND messages IS NOT NULL
                   AND jsonb_array_length(messages) > 0`;
      if (cursor) {
        sql += ` AND updated_at < $3`;
        params.push(cursor);
      }
      sql += ` ORDER BY updated_at DESC LIMIT $2`;
      const result = await dbQuery<{thread_id: string; title: string; created_at: string; updated_at: string; message_count: number}>(sql, params);
      const hasMore = result.rows.length > limit;
      const threads = hasMore ? result.rows.slice(0, limit) : result.rows;
      const nextCursor = hasMore ? threads[threads.length - 1].updated_at : null;
      res.json({
        threads: threads.map(r => ({ threadId: r.thread_id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at, messageCount: r.message_count })),
        nextCursor,
      });
    } catch (err) {
      console.error("[deep-agent] Thread list error:", err);
      res.status(500).json({ error: "Failed to list threads" });
    }
  });

  app.get("/api/deep-agent/threads/:id/messages", async (req: Request, res: Response) => {
    const threadId = req.params.id;
    const userId = resolveUserId(req);
    try {
      const result = await dbQuery<{messages: unknown; title: string}>(
        `SELECT messages, title FROM deep_agent_threads WHERE thread_id = $1 AND user_id = $2`,
        [threadId, userId]
      );
      if (result.rows.length === 0) {
        res.status(404).json({ error: "Thread not found or access denied" });
        return;
      }
      const row = result.rows[0];
      let messages = Array.isArray(row.messages) ? row.messages : [];
      let truncated = false;
      if (messages.length > 200) {
        messages = messages.slice(-200);
        truncated = true;
      }
      res.json({ threadId, title: row.title, messages, truncated });
    } catch (err) {
      console.error("[deep-agent] Thread messages fetch error:", err);
      res.status(500).json({ error: "Failed to fetch thread messages" });
    }
  });

  app.patch("/api/deep-agent/threads/:id", async (req: Request, res: Response) => {
    const threadId = req.params.id;
    const userId = resolveUserId(req);
    const { title } = req.body;
    if (!title || typeof title !== "string") {
      res.status(400).json({ error: "title is required" });
      return;
    }
    try {
      await dbQuery(
        `UPDATE deep_agent_threads SET title = $1, updated_at = NOW() WHERE thread_id = $2 AND user_id = $3`,
        [title.substring(0, 200), threadId, userId]
      );
      res.json({ updated: true });
    } catch (err) {
      console.error("[deep-agent] Thread rename error:", err);
      res.status(500).json({ error: "Failed to rename thread" });
    }
  });

  app.delete("/api/deep-agent/threads/:id", async (req: Request, res: Response) => {
    const threadId = req.params.id;
    try {
      const authProvider = detectAuthProvider();
      if (authProvider !== "none") {
        const userId = resolveUserId(req);
        await dbQuery(
          `DELETE FROM deep_agent_threads WHERE thread_id = $1 AND user_id = $2`,
          [threadId, userId]
        );
      } else {
        await dbQuery(
          `DELETE FROM deep_agent_threads WHERE thread_id = $1`,
          [threadId]
        );
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error("[deep-agent] Thread delete error:", err);
      res.status(500).json({ error: "Failed to delete thread" });
    }
  });

  app.get("/api/deep-agent/thread/:threadId/state", async (req: Request, res: Response) => {
    const threadId = req.params.threadId;
    try {
      const authProvider = detectAuthProvider();
      if (authProvider !== "none") {
        const userId = resolveUserId(req);
        const ownerCheck = await dbQuery<{ thread_id: string }>(
          `SELECT thread_id FROM deep_agent_threads WHERE thread_id = $1 AND user_id = $2`,
          [threadId, userId]
        );
        if (ownerCheck.rows.length === 0) {
          res.status(403).json({ error: "Thread not found or access denied" });
          return;
        }
      }

      const agent = await getDeepAgent();
      const state = await agent.getState({
        configurable: { thread_id: threadId },
      } as AgentRunnableConfig);

      const summary = summarizeThreadState(state);
      res.json({
        threadId,
        messageCount: summary.messageCount,
        roleCounts: summary.roleCounts,
        todosCount: summary.todosCount,
        hasStructuredResponse: summary.hasStructuredResponse,
      });
    } catch (err) {
      console.error("[deep-agent] Thread state fetch error:", err);
      res.status(500).json({ error: "Failed to fetch thread state" });
    }
  });

  app.get("/api/deep-agent/skills/system", async (_req: Request, res: Response) => {
    try {
      const result = await dbQuery<{name: string; description: string; domain: string; version: number}>(
        `SELECT name, description, domain, version FROM deep_system_skills WHERE active = true ORDER BY name`
      );
      res.json({ skills: result.rows });
    } catch (err) {
      console.error("[deep-agent] System skills list error:", err);
      res.status(500).json({ error: "Failed to list system skills" });
    }
  });

  app.get("/api/deep-agent/skills/user", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    try {
      const result = await dbQuery<{id: number; name: string; description: string; content: string; created_at: string; updated_at: string}>(
        `SELECT id, name, description, content, created_at, updated_at FROM deep_user_skills WHERE user_id = $1 ORDER BY updated_at DESC`,
        [userId]
      );
      res.json({ skills: result.rows });
    } catch (err) {
      console.error("[deep-agent] User skills list error:", err);
      res.status(500).json({ error: "Failed to list user skills" });
    }
  });

  app.post("/api/deep-agent/skills/user", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const { name, description, content } = req.body;
    if (!name || !content) {
      res.status(400).json({ error: "name and content are required" });
      return;
    }
    try {
      const result = await dbQuery<{id: number}>(
        `INSERT INTO deep_user_skills (user_id, name, description, content, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW()) RETURNING id`,
        [userId, name, description || "", content]
      );
      res.json({ id: result.rows[0].id, name });
    } catch (err) {
      console.error("[deep-agent] User skill create error:", err);
      res.status(500).json({ error: "Failed to create user skill" });
    }
  });

  app.put("/api/deep-agent/skills/user/:id", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const skillId = parseInt(req.params.id, 10);
    const { name, description, content } = req.body;
    try {
      await dbQuery(
        `UPDATE deep_user_skills SET name = COALESCE($1, name), description = COALESCE($2, description), content = COALESCE($3, content), updated_at = NOW()
         WHERE id = $4 AND user_id = $5`,
        [name, description, content, skillId, userId]
      );
      res.json({ updated: true, id: skillId });
    } catch (err) {
      console.error("[deep-agent] User skill update error:", err);
      res.status(500).json({ error: "Failed to update user skill" });
    }
  });

  app.delete("/api/deep-agent/skills/user/:id", async (req: Request, res: Response) => {
    const userId = resolveUserId(req);
    const skillId = parseInt(req.params.id, 10);
    try {
      await dbQuery(
        `DELETE FROM deep_user_skills WHERE id = $1 AND user_id = $2`,
        [skillId, userId]
      );
      res.json({ deleted: true });
    } catch (err) {
      console.error("[deep-agent] User skill delete error:", err);
      res.status(500).json({ error: "Failed to delete user skill" });
    }
  });

  app.get("/api/deep-agent/scorecards", async (_req: Request, res: Response) => {
    try {
      const scorecards = await getScorecards();
      const enriched = await Promise.all(
        scorecards.map(async (sc) => {
          try {
            const pre = await getPrecomputedResult(sc.id);
            const questionDate = sc.question.match(/\d{4}-\d{2}-\d{2}/)?.[0];
            const isFresh = pre && questionDate && pre.dataDate === questionDate;
            return {
              ...sc,
              precomputed: isFresh
                ? { available: true, computedAt: pre.computedAt, threadId: pre.threadId }
                : undefined,
            };
          } catch {
            return sc;
          }
        })
      );
      res.json({ scorecards: enriched });
    } catch (err) {
      console.error("[deep-agent] Scorecards fetch error:", err);
      res.status(500).json({ error: "Failed to fetch scorecards" });
    }
  });

  app.get("/api/deep-agent/scorecards/precomputed/:scorecardId", async (req: Request, res: Response) => {
    const { scorecardId } = req.params;
    try {
      const result = await getPrecomputedResult(scorecardId);
      if (!result) {
        res.json({ precomputed: null });
        return;
      }
      const scorecards = await getScorecards();
      const sc = scorecards.find((s) => s.id === scorecardId);
      const questionDate = sc?.question.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      if (questionDate && result.dataDate !== questionDate) {
        res.json({ precomputed: null });
        return;
      }
      res.json({ precomputed: result });
    } catch (err) {
      console.error("[deep-agent] Precomputed fetch error:", err);
      res.status(500).json({ error: "Failed to fetch precomputed result" });
    }
  });

  app.post("/api/deep-agent/scorecards/precomputed/:scorecardId/claim", async (req: Request, res: Response) => {
    const { scorecardId } = req.params;
    const userId = resolveUserId(req);
    try {
      const result = await getPrecomputedResult(scorecardId);
      if (!result) {
        res.status(404).json({ error: "No precomputed result available" });
        return;
      }
      const newThreadId = uuidv4();
      const title = result.question.substring(0, 100);
      const response = result.response as Record<string, unknown> | null;
      const turnMessages = JSON.stringify([
        { id: `user-${Date.now()}`, role: "user", content: result.question, timestamp: new Date().toISOString() },
        { id: `assistant-${Date.now() + 1}`, role: "assistant", content: (response?.summary as string) || "", blocks: response?.blocks || null, confidence: (response?.confidence as string) || null, followUpQuestions: response?.followUpQuestions || null, partial: false, timestamp: new Date().toISOString() },
      ]);
      await dbQuery(
        `INSERT INTO deep_agent_threads (thread_id, user_id, title, messages, created_at, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, NOW(), NOW())`,
        [newThreadId, userId, title, turnMessages]
      );
      res.json({ threadId: newThreadId, claimed: true });
    } catch (err) {
      console.error("[deep-agent] Claim precomputed error:", err);
      res.status(500).json({ error: "Failed to claim precomputed thread" });
    }
  });

  app.post("/api/deep-agent/scorecards/precompute/:scorecardId/trigger", async (req: Request, res: Response) => {
    const { scorecardId } = req.params;
    try {
      const result = await triggerPrecompute(scorecardId);
      const statusCode = result.status === "error" ? 404 : 202;
      res.status(statusCode).json(result);
    } catch (err) {
      console.error("[deep-agent] Trigger precompute error:", err);
      res.status(500).json({ error: "Failed to trigger precompute" });
    }
  });

  console.log("[deep-agent] REST routes registered");
}
