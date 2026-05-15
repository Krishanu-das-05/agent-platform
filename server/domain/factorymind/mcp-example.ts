import type { ConnectorDefinition } from "../../platform/connectors/types";

// Example: adding a GitHub MCP connector to FactoryMind
// Uncomment and add to factoryMindConfig.connectors[] to use

export const GITHUB_MCP_CONNECTOR: ConnectorDefinition = {
  id: "github_mcp",
  type: "mcp",
  name: "GitHub Issues",
  description: "Access GitHub issues and PRs via MCP",
  config: {
    type: "mcp",
    serverUrl: "http://localhost:3001",
    serverName: "github-mcp",
    toolNames: ["list_issues", "get_issue", "create_issue"],
    apiKey: process.env.GITHUB_MCP_API_KEY,
  },
};

// To use: push GITHUB_MCP_CONNECTOR to factoryMindConfig.connectors
// Then add tools that reference connectorId: 'github_mcp'
