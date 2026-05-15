export type ConnectorType = 'postgres' | 'mcp' | 'rest_api' | 'static';

export interface ConnectorDefinition {
  id: string;
  type: ConnectorType;
  name: string;
  description: string;
  config: PostgresConfig | McpConfig | RestApiConfig | StaticConfig;
}

export interface PostgresConfig {
  type: 'postgres';
  queryFn: (sql: string, params?: unknown[]) => Promise<unknown[]>;
  schema?: string;
  allowedTables?: string[];
  maxRows?: number;
}

export interface McpConfig {
  type: 'mcp';
  serverUrl: string;
  serverName: string;
  toolNames: string[];
  apiKey?: string;
}

export interface RestApiConfig {
  type: 'rest_api';
  baseUrl: string;
  headers?: Record<string, string>;
  endpoints: RestEndpointDef[];
}

export interface RestEndpointDef {
  name: string;
  path: string;
  method: 'GET' | 'POST';
  description: string;
  paramSchema?: Record<string, unknown>;
}

export interface StaticConfig {
  type: 'static';
  data: Record<string, unknown[]>;
}

export interface ConnectorQuery {
  connectorId: string;
  query: string;
  params?: unknown[];
  metadata?: Record<string, unknown>;
}

export interface ConnectorResult {
  rows: unknown[];
  connectorId: string;
  connectorType: ConnectorType;
  executionMs: number;
  rowCount: number;
  truncated: boolean;
}
