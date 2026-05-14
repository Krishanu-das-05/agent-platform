import { describe, it, expect, beforeEach, vi } from "vitest";
import { ToolExecutor } from "../tool-executor";
import { getToolRegistry } from "../tool-registry";
import type { ToolDefinition, ToolResult } from "../types";

describe("ToolExecutor", () => {
  let executor: ToolExecutor;

  beforeEach(() => {
    executor = new ToolExecutor();
  });

  it("returns error for unknown tools", async () => {
    const result = await executor.execute({
      id: "test-1",
      name: "nonexistent_tool",
      input: {},
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Unknown tool");
    expect(result.error).toContain("nonexistent_tool");
  });

  it("executes a registered tool successfully", async () => {
    const mockTool: ToolDefinition = {
      name: "test_tool",
      description: "A test tool",
      inputSchema: { type: "object", properties: {} },
      tier: 0,
      domain: "kpi",
      allowedAgents: [],
      execute: async () => ({
        success: true,
        type: "sql_result",
        data: "test data",
        rowCount: 5,
        durationMs: 10,
      }),
    };

    const registry = getToolRegistry();
    await registry.register(mockTool);

    const result = await executor.execute({
      id: "test-2",
      name: "test_tool",
      input: {},
    });

    expect(result.success).toBe(true);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("handles tool execution errors gracefully", async () => {
    const failingTool: ToolDefinition = {
      name: "failing_tool",
      description: "A tool that fails",
      inputSchema: { type: "object", properties: {} },
      tier: 0,
      domain: "kpi",
      allowedAgents: [],
      execute: async () => {
        throw new Error("Simulated failure");
      },
    };

    const registry = getToolRegistry();
    await registry.register(failingTool);

    const result = await executor.execute({
      id: "test-3",
      name: "failing_tool",
      input: {},
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Simulated failure");
  });

  it("times out long-running tools", async () => {
    const slowTool: ToolDefinition = {
      name: "slow_tool",
      description: "A slow tool",
      inputSchema: { type: "object", properties: {} },
      tier: 0,
      domain: "kpi",
      allowedAgents: [],
      execute: async () => {
        await new Promise((r) => setTimeout(r, 60_000));
        return { success: true, type: "sql_result", data: null, durationMs: 0 };
      },
    };

    const registry = getToolRegistry();
    await registry.register(slowTool);

    const result = await executor.execute({
      id: "test-4",
      name: "slow_tool",
      input: {},
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("timed out");
  }, 35_000);

  it("executeBatch runs multiple tools in parallel", async () => {
    const fastTool: ToolDefinition = {
      name: "fast_tool",
      description: "A fast tool",
      inputSchema: { type: "object", properties: {} },
      tier: 0,
      domain: "kpi",
      allowedAgents: [],
      execute: async (input) => ({
        success: true,
        type: "sql_result",
        data: input.value,
        rowCount: 1,
        durationMs: 5,
      }),
    };

    const registry = getToolRegistry();
    await registry.register(fastTool);

    const results = await executor.executeBatch([
      { id: "batch-1", name: "fast_tool", input: { value: "a" } },
      { id: "batch-2", name: "fast_tool", input: { value: "b" } },
    ]);

    expect(results.size).toBe(2);
    expect(results.get("batch-1")?.success).toBe(true);
    expect(results.get("batch-2")?.success).toBe(true);
  });
});
