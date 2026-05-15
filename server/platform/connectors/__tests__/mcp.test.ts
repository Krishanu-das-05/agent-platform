import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { executeMcp, ConnectorError } from "../mcp.connector";
import type { McpConfig, ConnectorQuery } from "../types";

describe("MCP Connector", () => {
  const config: McpConfig = {
    type: "mcp",
    serverUrl: "http://localhost:3001",
    serverName: "test-mcp",
    toolNames: ["list_issues"],
    apiKey: "test-key",
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends correct JSON-RPC 2.0 request format", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        jsonrpc: "2.0",
        id: "abc",
        result: {
          content: [{ type: "text", text: JSON.stringify([{ id: 1, title: "Bug" }]) }],
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const query: ConnectorQuery = {
      connectorId: "github_mcp",
      query: "list_issues",
      params: [{ repo: "test/repo" }] as any,
    };

    const result = await executeMcp(config, query);

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "Authorization": "Bearer test-key",
        }),
      })
    );

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.jsonrpc).toBe("2.0");
    expect(body.method).toBe("tools/call");
    expect(body.params.name).toBe("list_issues");
    expect(body.id).toBeDefined();

    expect(result.rows).toEqual([{ id: 1, title: "Bug" }]);
    expect(result.connectorType).toBe("mcp");
  });

  it("returns ConnectorError on HTTP 401 response", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });
    vi.stubGlobal("fetch", mockFetch);

    const query: ConnectorQuery = {
      connectorId: "github_mcp",
      query: "list_issues",
    };

    await expect(executeMcp(config, query)).rejects.toThrow(ConnectorError);
    await expect(executeMcp(config, query)).rejects.toThrow("HTTP 401");
  });
});
