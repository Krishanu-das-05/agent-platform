export { 
  getPool,
  initPool,
  getConnectionString,
  query, 
  queryOne, 
  checkConnection, 
  closeConnection 
} from "./connection";

export { 
  kpiShiftIndicators, 
  downtimeEvents,
  copilotThreads,
  type KpiShiftIndicatorRecord,
  type DowntimeEventRecord,
  type NewKpiShiftIndicator,
  type NewDowntimeEvent,
  type CopilotThread,
  type NewCopilotThread,
} from "./schema";
