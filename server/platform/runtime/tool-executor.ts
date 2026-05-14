import type { ToolCall, ToolResult } from "../types/runtime-types";
import { getToolRegistry } from "./tool-registry";

// ---------------------------------------------------------------------------
// Tool Executor — Handles execution, timeouts, retries
// ---------------------------------------------------------------------------

const DEFAULT_TIMEOUT_MS = 30_000;
const DELEGATION_TIMEOUT_MS = 150_000;
const LOOKUP_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 1;

function getTimeoutForTool(toolName: string): number {
  if (toolName === "delegate" || toolName === "delegate_parallel") return DELEGATION_TIMEOUT_MS;
  if (toolName.includes("sql")) return DEFAULT_TIMEOUT_MS;
  if (toolName.includes("lookup")) return LOOKUP_TIMEOUT_MS;
  return DEFAULT_TIMEOUT_MS;
}

async function executeWithTimeout(
  fn: () => Promise<ToolResult>,
  timeoutMs: number
): Promise<ToolResult> {
  const timeoutPromise = new Promise<ToolResult>((_, reject) => {
    setTimeout(() => reject(new Error(`Tool execution timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([fn(), timeoutPromise]);
}

function isTransientError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("timeout") ||
      msg.includes("connection") ||
      msg.includes("econnreset") ||
      msg.includes("socket hang up")
    );
  }
  return false;
}

export class ToolExecutor {
  async execute(toolCall: ToolCall): Promise<ToolResult> {
    const registry = getToolRegistry();
    const toolDef = registry.getByName(toolCall.name);

    if (!toolDef) {
      return {
        success: false,
        type: "error",
        data: null,
        durationMs: 0,
        error: `Unknown tool: "${toolCall.name}". Available tools: ${registry.getAll().map((t) => t.name).join(", ")}`,
      };
    }

    const timeoutMs = getTimeoutForTool(toolCall.name);
    const startTime = Date.now();
    let lastError: string | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const result = await executeWithTimeout(
          () => toolDef.execute(toolCall.input),
          timeoutMs
        );
        return {
          ...result,
          durationMs: Date.now() - startTime,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);

        if (attempt < MAX_RETRIES && isTransientError(err)) {
          const backoff = Math.pow(2, attempt) * 1000;
          await new Promise((r) => setTimeout(r, backoff));
          continue;
        }
        break;
      }
    }

    return {
      success: false,
      type: "error",
      data: null,
      durationMs: Date.now() - startTime,
      error: lastError || "Tool execution failed",
    };
  }

  async executeBatch(toolCalls: ToolCall[]): Promise<Map<string, ToolResult>> {
    const results = new Map<string, ToolResult>();
    const promises = toolCalls.map(async (tc) => {
      const result = await this.execute(tc);
      results.set(tc.id, result);
    });
    await Promise.allSettled(promises);
    return results;
  }
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

let executorInstance: ToolExecutor | null = null;

export function getToolExecutor(): ToolExecutor {
  if (!executorInstance) {
    executorInstance = new ToolExecutor();
  }
  return executorInstance;
}
