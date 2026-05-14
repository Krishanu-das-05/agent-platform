import type { DataSourceConfig } from "../../platform/types/domain-config";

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
