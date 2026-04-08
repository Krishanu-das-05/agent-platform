import type { Express, Request, Response } from "express";
import crypto from "node:crypto";
import { resolveUserId, detectAuthProvider } from "../auth/identity";
import { query } from "../db/connection";
import { BaseMessage } from "@langchain/core/messages";
import { getCompiledGraph } from "./graph";
import { storage } from "../postgres-storage";
import { scanForIssues } from "./issue-scanner";
import { getMessageTypeStr } from "./copilot-shared";
import { MODEL_PRESETS, DEFAULT_MODEL_PRESET } from "./config";
import type { ResponseBlock } from "@shared/schema";

function generateId(): string {
  return crypto.randomUUID();
}

export function registerCopilotRoutes(app: Express): void {

  app.post("/api/copilot/threads", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const threadId = generateId();
      await storage.createThread(threadId, userId);
      res.json({ threadId });
    } catch (error: unknown) {
      console.error("Error creating thread:", error);
      res.status(500).json({ error: "Failed to create thread" });
    }
  });

  app.get("/api/copilot/threads", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const threads = await storage.listThreads(userId);
      res.json(threads);
    } catch (error: unknown) {
      console.error("Error listing threads:", error);
      res.status(500).json({ error: "Failed to list threads" });
    }
  });

  app.delete("/api/copilot/threads/:threadId", async (req: Request, res: Response) => {
    try {
      const { threadId } = req.params;
      const authProvider = detectAuthProvider();
      if (authProvider !== "none") {
        const userId = resolveUserId(req);
        await storage.deleteThread(threadId, userId);
      } else {
        await storage.deleteThread(threadId);
      }
      res.json({ success: true });
    } catch (error: unknown) {
      console.error("Error deleting thread:", error);
      res.status(500).json({ error: "Failed to delete thread" });
    }
  });

  app.get("/api/copilot/threads/:threadId/messages", async (req: Request, res: Response) => {
    try {
      const { threadId } = req.params;
      const authProvider = detectAuthProvider();
      if (authProvider !== "none") {
        const userId = resolveUserId(req);
        const ownerCheck = await query<{ thread_id: string }>(
          "SELECT thread_id FROM copilot_threads WHERE thread_id = $1 AND user_id = $2",
          [threadId, userId]
        );
        if (ownerCheck.rows.length === 0) {
          res.status(403).json({ error: "Thread not found or access denied" });
          return;
        }
      }
      const graph = await getCompiledGraph();

      const config = { configurable: { thread_id: threadId } };
      const state = await graph.getState(config);

      if (!state?.values?.messages) {
        res.json({ messages: [] });
        return;
      }

      const messages = state.values.messages
        .filter((msg: BaseMessage) => {
          const type = getMessageTypeStr(msg);
          return type === "human" || type === "ai";
        })
        .map((msg: BaseMessage, idx: number) => {
          let content = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);
          const entry: { id: string; role: string; content: string; timestamp: string; blocks?: ResponseBlock[] } = {
            id: `msg_${idx}`,
            role: getMessageTypeStr(msg) === "human" ? "user" : "assistant",
            content,
            timestamp: new Date().toISOString(),
          };
          let blocks = msg.additional_kwargs?.response_blocks as ResponseBlock[] | undefined;
          if (!blocks || !Array.isArray(blocks) || blocks.length === 0) {
            try {
              const trimmed = content.trim();
              if (trimmed.startsWith("{") && trimmed.includes('"blocks"')) {
                const parsed = JSON.parse(trimmed) as { blocks?: Array<{ type: string; content?: string }>; [key: string]: unknown };
                if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0 &&
                    parsed.blocks.every((b: { type: string; content?: string }) => b && typeof b.type === "string") &&
                    Object.keys(parsed).length <= 2) {
                  blocks = parsed.blocks as ResponseBlock[];
                  const textParts = parsed.blocks
                    .filter((b: { type: string; content?: string }) => b.type === "text")
                    .map((b: { type: string; content?: string }) => b.content || "");
                  entry.content = textParts.join("\n\n") || "Analysis complete.";
                }
              }
            } catch (e) {
              console.warn("Failed to parse message blocks for thread history:", e);
            }
          }
          if (blocks && Array.isArray(blocks) && blocks.length > 0) {
            entry.blocks = blocks;
          }
          return entry;
        });

      res.json({ messages });
    } catch (error: unknown) {
      console.error("Error getting thread messages:", error);
      res.status(500).json({ error: "Failed to get messages" });
    }
  });

  app.get("/api/copilot/models", (_req: Request, res: Response) => {
    const models = Object.entries(MODEL_PRESETS).map(([key, preset]) => ({
      key,
      ...preset,
    }));
    res.json({ models, default: DEFAULT_MODEL_PRESET });
  });

  app.get("/api/copilot/issues", async (req: Request, res: Response) => {
    try {
      const filters = {
        includePlanned: req.query.includePlanned === "true",
        includeAbnehmer: req.query.includeAbnehmer !== "false",
        includeZubringer: req.query.includeZubringer !== "false",
        dateFrom: req.query.dateFrom as string | undefined,
        dateTo: req.query.dateTo as string | undefined,
      };
      const lang = (req.query.lang as string)?.startsWith("de") ? "de" : "en";

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Issue scan timed out")), 30000)
      );

      const result = await Promise.race([scanForIssues(filters, lang), timeoutPromise]);
      res.json(result);
    } catch (error: unknown) {
      console.error("Issue scan error:", error);
      const errorMessage = error instanceof Error ? error.message : "Issue scan failed";
      res.status(500).json({ issues: [], error: errorMessage });
    }
  });
}
