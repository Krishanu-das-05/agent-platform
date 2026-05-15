import type { McpConfig, ConnectorQuery, ConnectorResult } from "./types";

// TODO: Use MCP client to call config.serverUrl with the tool
// name from query.query and params from query.params
// Returns tool result mapped to ConnectorResult format

export async function executeMcp(
  config: McpConfig,
  query: ConnectorQuery
): Promise<ConnectorResult> {
  console.log(`[MCP Connector] ${config.serverName} - not yet implemented`);

  return {
    rows: [],
    connectorId: query.connectorId,
    connectorType: 'mcp',
    executionMs: 0,
    rowCount: 0,
    truncated: false,
  };
}
