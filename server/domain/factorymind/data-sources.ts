import type { DataSourceConfig } from "../../platform/types/domain-config";
import type { ConnectorDefinition } from "../../platform/connectors/types";
import { agentQuery } from "../../db/connection";

// ---------------------------------------------------------------------------
// FactoryMind Data Sources — Mercedes-Benz Hall 46 production tables
// ---------------------------------------------------------------------------

export const ALL_TABLES = [
  "kpi_shift_indicators",
  "downtime_events",
  "orders_data",
  "faults_data",
  "screw_measurements",
];

/** @deprecated Use CONNECTORS instead */
export const DATA_SOURCES: DataSourceConfig[] = [
  {
    name: "kpi",
    tables: ["kpi_shift_indicators"],
  },
  {
    name: "downtime",
    tables: ["downtime_events"],
  },
  {
    name: "mrs",
    tables: ["orders_data", "faults_data", "screw_measurements"],
  },
];

// ---------------------------------------------------------------------------
// Connector Definition — wraps existing agentQuery for registry
// ---------------------------------------------------------------------------

async function queryFn(sql: string, params?: unknown[]): Promise<unknown[]> {
  const result = await agentQuery(sql, params as never);
  return result.rows;
}

export const PRIMARY_CONNECTOR: ConnectorDefinition = {
  id: 'factorymind_db',
  type: 'postgres',
  name: 'Hall 46 Production Database',
  description: 'Mercedes-Benz Hall 46 manufacturing data',
  config: {
    type: 'postgres',
    queryFn,
    schema: process.env.PG_SCHEMA ?? 'factorymind_hall46',
    allowedTables: [
      'kpi_shift_indicators',
      'downtime_events',
      'orders_data',
      'faults_data',
      'screw_measurements',
    ],
    maxRows: 1000,
  },
};

export const CONNECTORS: ConnectorDefinition[] = [PRIMARY_CONNECTOR];
