import { pgTable, serial, text, integer, numeric, date, timestamp, boolean, index, uniqueIndex, jsonb } from "drizzle-orm/pg-core";

/**
 * KPI Shift Indicators Table
 * Stores production KPIs per shift - one row = one shift at one production line
 */
export const kpiShiftIndicators = pgTable("kpi_shift_indicators", {
  id: serial("id").primaryKey(),
  
  // Location identifiers
  plant: text("plant").notNull(),
  department: text("department"),
  shop: text("shop"),
  area: text("area"),
  kpiName: text("kpi_name").notNull(),
  
  // Time identifiers
  productionDay: date("production_day").notNull(),
  shift: integer("shift").notNull(),
  teamName: text("team_name"),
  
  // Core metrics
  actual: numeric("actual"),
  plan: numeric("plan"),
  delta: numeric("delta"),
  
  // Availability metrics
  availability: numeric("availability"),
  utilization: numeric("utilization"),
  availabilityTechnic: numeric("availability_technic"),
  availabilityOrganization: numeric("availability_organization"),
  availabilityUnknown: numeric("availability_unknown"),
  
  // Time metrics
  noProduction: numeric("no_production"),
  productiveFreeTime: numeric("productive_free_time"),
  operationTime: numeric("operation_time"),
  businessOperationTime: numeric("business_operation_time"),
  
  // Loss categories (in minutes)
  unknown: numeric("unknown"),
  smallFailures: numeric("small_failures"),
  technicalDown: numeric("technical_down"),
  orgFault: numeric("org_fault"),
  setupTime: numeric("setup_time"),
  startUp: numeric("start_up"),
  manualSmallDowntimes: numeric("manual_small_downtimes"),
  quality: numeric("quality"),
  runShort: numeric("run_short"),
  runFull: numeric("run_full"),
  logistics: numeric("logistics"),
  tpmNotPlanned: numeric("tpm_not_planned"),
  cycleTimeVariation: numeric("cycle_time_variation"),
  cycleTimeLosses: numeric("cycle_time_losses"),
  
  // Aggregated losses
  lossesTechnic: numeric("losses_technic"),
  lossesOrganization: numeric("losses_organization"),
  lossesQualityMaterialSupply: numeric("losses_quality_material_supply"),
  lossesSmallFailures: numeric("losses_small_failures"),
  lossesQhSmall: numeric("losses_qh_small"),
  lossesRunShort: numeric("losses_run_short"),
  lossesRunFull: numeric("losses_run_full"),
  lossesUnknown: numeric("losses_unknown"),
  lossesOrientationValue: numeric("losses_orientation_value"),
  lossesTotal: numeric("losses_total"),
  lossesTotalExclRuns: numeric("losses_total_excl_runs"),
  
  // OEE metrics
  oee: numeric("oee"),
  oeeTarget: numeric("oee_target"),
  
  // Timestamps
  timestamp: timestamp("timestamp", { withTimezone: true }),
}, (table) => [
  index("idx_kpi_production_day").on(table.productionDay),
  index("idx_kpi_name").on(table.kpiName),
  index("idx_kpi_day_name").on(table.productionDay, table.kpiName),
]);

/**
 * Downtime Events Table
 * Individual downtime events with 4-level classification hierarchy
 */
export const downtimeEvents = pgTable("downtime_events", {
  id: serial("id").primaryKey(),
  downtimeId: text("downtime_id").unique(),
  
  // Location identifiers
  plant: text("plant"),
  shop: text("shop"),
  department: text("department"),
  area: text("area"),
  kpiName: text("kpi_name"),
  
  // Time identifiers
  productionDay: date("production_day").notNull(),
  shiftNumber: integer("shift_number"),
  
  // Event timestamps
  downtimeStart: timestamp("downtime_start", { withTimezone: true }),
  downtimeEnd: timestamp("downtime_end", { withTimezone: true }),
  downtimeDuration: integer("downtime_duration"), // in seconds (raw from source)
  
  // Classification hierarchy
  downtimeType: text("downtime_type"), // Level 1: Technik, Organisation, etc.
  classification1: text("classification_1"),
  classification2: text("classification_2"), // Level 2
  classification3: text("classification_3"), // Level 3
  classification4: text("classification_4"), // Level 4
  
  // Flags
  controlledDowntime: boolean("controlled_downtime").default(false),
  
  // Station information
  productionStation: text("production_station"),
  
  // Additional details
  messageText: text("message_text"),
  downtimeDescription: text("downtime_description"),
  gaeWaterfall: text("gae_waterfall"),
  typeOfLosses: text("type_of_losses"),
}, (table) => [
  index("idx_downtime_production_day").on(table.productionDay),
  index("idx_downtime_station").on(table.productionStation),
  index("idx_downtime_type").on(table.downtimeType),
  index("idx_downtime_kpi_name").on(table.kpiName),
  index("idx_downtime_day_type").on(table.productionDay, table.downtimeType),
]);

// Type exports for TypeScript
export type KpiShiftIndicatorRecord = typeof kpiShiftIndicators.$inferSelect;
export type DowntimeEventRecord = typeof downtimeEvents.$inferSelect;
export type NewKpiShiftIndicator = typeof kpiShiftIndicators.$inferInsert;
export type NewDowntimeEvent = typeof downtimeEvents.$inferInsert;

export const copilotThreads = pgTable("copilot_threads", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id").notNull().unique(),
  userId: text("user_id").notNull(),
  title: text("title").default("New conversation"),
  messagePreview: text("message_preview"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_copilot_threads_user").on(table.userId),
  index("idx_copilot_threads_updated").on(table.updatedAt),
]);

export type CopilotThread = typeof copilotThreads.$inferSelect;
export type NewCopilotThread = typeof copilotThreads.$inferInsert;

export const deepSystemSkills = pgTable("deep_system_skills", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull(),
  content: text("content").notNull(),
  domain: text("domain").notNull(),
  version: integer("version").notNull().default(1),
  active: boolean("active").notNull().default(true),
});

export const deepUserSkills = pgTable("deep_user_skills", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_deep_user_skills_user_id").on(table.userId),
]);

export type DeepSystemSkill = typeof deepSystemSkills.$inferSelect;
export type NewDeepSystemSkill = typeof deepSystemSkills.$inferInsert;
export type DeepUserSkill = typeof deepUserSkills.$inferSelect;
export type NewDeepUserSkill = typeof deepUserSkills.$inferInsert;

export const deepAgentThreads = pgTable("deep_agent_threads", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id").notNull().unique(),
  userId: text("user_id").notNull(),
  title: text("title").notNull().default("New Investigation"),
  messages: jsonb("messages"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_deep_agent_threads_user_id").on(table.userId),
  index("idx_deep_agent_threads_thread_id").on(table.threadId),
]);

export type DeepAgentThread = typeof deepAgentThreads.$inferSelect;
export type NewDeepAgentThread = typeof deepAgentThreads.$inferInsert;

export const precomputedScorecards = pgTable("precomputed_scorecards", {
  id: serial("id").primaryKey(),
  scorecardId: text("scorecard_id").notNull(),
  dataDate: text("data_date").notNull(),
  threadId: text("thread_id").notNull(),
  question: text("question").notNull(),
  response: jsonb("response").notNull(),
  status: text("status").notNull().default("completed"),
  error: text("error"),
  computedAt: timestamp("computed_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_precomputed_scorecards_id").on(table.scorecardId),
  uniqueIndex("idx_precomputed_scorecards_unique").on(table.scorecardId, table.dataDate),
]);

export type PrecomputedScorecard = typeof precomputedScorecards.$inferSelect;
export type NewPrecomputedScorecard = typeof precomputedScorecards.$inferInsert;

