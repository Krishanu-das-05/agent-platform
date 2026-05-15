import type { StaticConfig, ConnectorQuery, ConnectorResult } from "./types";

export async function executeStatic(
  config: StaticConfig,
  query: ConnectorQuery
): Promise<ConnectorResult> {
  const startTime = Date.now();
  const tableName = query.query;
  const rows = config.data[tableName];

  if (!rows) {
    return {
      rows: [],
      connectorId: query.connectorId,
      connectorType: 'static',
      executionMs: Date.now() - startTime,
      rowCount: 0,
      truncated: false,
    };
  }

  let resultRows = [...rows];

  if (query.metadata?.filter && typeof query.metadata.filter === 'object') {
    const filter = query.metadata.filter as Record<string, unknown>;
    resultRows = resultRows.filter(row => {
      const record = row as Record<string, unknown>;
      return Object.entries(filter).every(([key, value]) => record[key] === value);
    });
  }

  return {
    rows: resultRows,
    connectorId: query.connectorId,
    connectorType: 'static',
    executionMs: Date.now() - startTime,
    rowCount: resultRows.length,
    truncated: false,
  };
}
