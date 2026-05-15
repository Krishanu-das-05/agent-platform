import type { PostgresConfig, ConnectorQuery, ConnectorResult } from "./types";
import { ConnectorError } from "./errors";

const FORBIDDEN_PATTERNS = [
  /\b(CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i,
  /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT)\b/i,
  /\b(GRANT|REVOKE|VACUUM|ANALYZE|REINDEX|CLUSTER)\b/i,
  /\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i,
  /\b(COPY|EXECUTE|PREPARE|DEALLOCATE|LOAD|pg_)\b/i,
  /\b(pg_sleep|pg_terminate|pg_cancel|lo_import|lo_export)\b/i,
];

function extractTableNames(sql: string): string[] {
  const tables: string[] = [];
  const fromRegex = /\bFROM\s+([a-z_][a-z0-9_]*)/gi;
  const joinRegex = /\bJOIN\s+([a-z_][a-z0-9_]*)/gi;

  let match: RegExpExecArray | null;
  while ((match = fromRegex.exec(sql)) !== null) {
    tables.push(match[1].toLowerCase());
  }
  while ((match = joinRegex.exec(sql)) !== null) {
    tables.push(match[1].toLowerCase());
  }
  return [...new Set(tables)];
}

export async function executePostgres(
  config: PostgresConfig,
  query: ConnectorQuery
): Promise<ConnectorResult> {
  const startTime = Date.now();
  const connectorId = query.connectorId;
  const sql = query.query.trim();

  if (!/^\s*(SELECT|WITH)\b/i.test(sql)) {
    throw new ConnectorError(connectorId, "Only SELECT queries are allowed");
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(sql)) {
      throw new ConnectorError(connectorId, `Forbidden SQL pattern: ${pattern.source}`);
    }
  }

  if (config.allowedTables && config.allowedTables.length > 0) {
    const referenced = extractTableNames(sql);
    const disallowed = referenced.filter(t => !config.allowedTables!.includes(t));
    if (disallowed.length > 0) {
      throw new ConnectorError(
        connectorId,
        `Table access denied: ${disallowed.join(", ")}. Allowed: ${config.allowedTables.join(", ")}`
      );
    }
  }

  const rows = await config.queryFn(sql, query.params) as unknown[];
  const maxRows = config.maxRows ?? 1000;
  const truncated = rows.length > maxRows;
  const resultRows = truncated ? rows.slice(0, maxRows) : rows;

  return {
    rows: resultRows,
    connectorId,
    connectorType: 'postgres',
    executionMs: Date.now() - startTime,
    rowCount: resultRows.length,
    truncated,
  };
}
