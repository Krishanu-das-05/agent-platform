import type {
  ConnectorDefinition,
  ConnectorQuery,
  ConnectorResult,
  PostgresConfig,
  McpConfig,
  RestApiConfig,
  StaticConfig,
} from "./types";
import { ConnectorError } from "./errors";
import { executePostgres } from "./postgres.connector";
import { executeMcp } from "./mcp.connector";
import { executeRestApi } from "./rest-api.connector";
import { executeStatic } from "./static.connector";

class ConnectorRegistry {
  private connectors = new Map<string, ConnectorDefinition>();

  register(def: ConnectorDefinition): void {
    if (this.connectors.has(def.id)) {
      throw new ConnectorError(def.id, `Connector with id "${def.id}" is already registered`);
    }
    if (def.config.type !== def.type) {
      throw new ConnectorError(def.id, `Config type "${def.config.type}" does not match connector type "${def.type}"`);
    }
    this.connectors.set(def.id, def);
  }

  async execute(query: ConnectorQuery): Promise<ConnectorResult> {
    const connector = this.connectors.get(query.connectorId);
    if (!connector) {
      throw new ConnectorError(
        query.connectorId,
        `Connector "${query.connectorId}" not found. Available: ${[...this.connectors.keys()].join(", ")}`
      );
    }

    switch (connector.type) {
      case 'postgres':
        return executePostgres(connector.config as PostgresConfig, query);
      case 'mcp':
        return executeMcp(connector.config as McpConfig, query);
      case 'rest_api':
        return executeRestApi(connector.config as RestApiConfig, query);
      case 'static':
        return executeStatic(connector.config as StaticConfig, query);
    }
  }

  get(id: string): ConnectorDefinition | undefined {
    return this.connectors.get(id);
  }

  list(): ConnectorDefinition[] {
    return [...this.connectors.values()];
  }

  has(id: string): boolean {
    return this.connectors.has(id);
  }
}

export const connectorRegistry = new ConnectorRegistry();

export { ConnectorRegistry };
export * from "./types";
export { ConnectorError } from "./errors";
