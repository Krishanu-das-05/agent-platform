import { randomUUID } from "crypto";
import type { McpConfig, ConnectorQuery, ConnectorResult } from "./types";

export class ConnectorError extends Error {
  constructor(message: string, public statusCode?: number) {
    super(message);
    this.name = "ConnectorError";
  }
}

export async function executeMcp(
  config: McpConfig,
  query: ConnectorQuery
): Promise<ConnectorResult> {
  const start = Date.now();

  const isToolList = query.query === "__list_tools__";
  const rpcRequest = {
    jsonrpc: "2.0",
    id: randomUUID(),
    method: isToolList ? "tools/list" : "tools/call",
    params: isToolList
      ? {}
      : { name: query.query, arguments: query.params ?? {} },
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json",
  };
  if (config.apiKey) {
    headers["Authorization"] = `Bearer ${config.apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let res: Response;
  try {
    res = await fetch(config.serverUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(rpcRequest),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === "AbortError") {
      throw new ConnectorError("MCP request timed out (30s)");
    }
    throw new ConnectorError(`MCP connection failed: ${err instanceof Error ? err.message : "Unknown error"}`);
  } finally {
    clearTimeout(timeout);
  }

  if (!res.ok) {
    throw new ConnectorError(`MCP server returned HTTP ${res.status}`, res.status);
  }

  const json = await res.json() as any;

  if (json.error) {
    throw new ConnectorError(`MCP RPC error: ${json.error.message ?? JSON.stringify(json.error)}`);
  }

  let rows: unknown[];

  if (isToolList) {
    rows = Array.isArray(json.result?.tools) ? json.result.tools : [];
  } else {
    const content = json.result?.content;
    if (!Array.isArray(content)) {
      rows = [];
    } else {
      const textParts = content
        .filter((c: any) => c.type === "text")
        .map((c: any) => c.text);

      const combined = textParts.join("");
      try {
        const parsed = JSON.parse(combined);
        rows = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        rows = textParts.map((t: string) => ({ text: t }));
      }
    }
  }

  return {
    rows,
    connectorId: query.connectorId,
    connectorType: "mcp",
    executionMs: Date.now() - start,
    rowCount: rows.length,
    truncated: false,
  };
}
