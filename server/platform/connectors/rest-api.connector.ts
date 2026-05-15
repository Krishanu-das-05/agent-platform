import type { RestApiConfig, ConnectorQuery, ConnectorResult } from "./types";

// TODO: Use fetch() to call config.baseUrl + endpoint path
// Match query.query to config.endpoints[].name, use query.params for body/query params
// Returns response JSON mapped to ConnectorResult format

export async function executeRestApi(
  config: RestApiConfig,
  query: ConnectorQuery
): Promise<ConnectorResult> {
  console.log(`[REST API Connector] ${config.baseUrl} - not yet implemented`);

  return {
    rows: [],
    connectorId: query.connectorId,
    connectorType: 'rest_api',
    executionMs: 0,
    rowCount: 0,
    truncated: false,
  };
}
