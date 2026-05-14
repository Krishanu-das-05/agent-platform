import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uuid,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// User Personas
// ---------------------------------------------------------------------------

export const userPersonas = pgTable("user_personas", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  personaType: text("persona_type").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_user_personas_user_id").on(table.userId),
  uniqueIndex("idx_user_personas_user_persona").on(table.userId, table.personaType),
]);

export type UserPersona = typeof userPersonas.$inferSelect;
export type NewUserPersona = typeof userPersonas.$inferInsert;

// ---------------------------------------------------------------------------
// Runtime Tasks (AgentRuntime state persistence + queue)
// ---------------------------------------------------------------------------

export const runtimeTasks = pgTable("runtime_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  threadId: text("thread_id").notNull(),
  userId: text("user_id").notNull(),
  agentId: text("agent_id").notNull(),
  taskType: text("task_type").notNull(),
  status: text("status").notNull().default("queued"),
  priority: integer("priority").notNull().default(1000000),
  objective: text("objective").notNull(),
  state: jsonb("state"),
  iteration: integer("iteration").notNull().default(0),
  confidence: real("confidence").notNull().default(0),
  maxIterations: integer("max_iterations").notNull().default(20),
  startedAt: timestamp("started_at", { withTimezone: true }),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  result: jsonb("result"),
  error: text("error"),
  parentTaskId: uuid("parent_task_id"),
  triggerName: text("trigger_name"),
}, (table) => [
  index("idx_runtime_tasks_status").on(table.status),
  index("idx_runtime_tasks_user_id").on(table.userId),
  index("idx_runtime_tasks_thread_id").on(table.threadId),
  index("idx_runtime_tasks_priority").on(table.priority),
]);

export type RuntimeTask = typeof runtimeTasks.$inferSelect;
export type NewRuntimeTask = typeof runtimeTasks.$inferInsert;

// ---------------------------------------------------------------------------
// Feature Flags
// ---------------------------------------------------------------------------

export const featureFlags = pgTable("feature_flags", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull().default("false"),
  description: text("description"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type FeatureFlag = typeof featureFlags.$inferSelect;
export type NewFeatureFlag = typeof featureFlags.$inferInsert;

// ---------------------------------------------------------------------------
// Cost Budget Tracking
// ---------------------------------------------------------------------------

export const configBudgets = pgTable("config_budgets", {
  id: serial("id").primaryKey(),
  domain: text("domain").notNull().unique(),
  dailyLimitUsd: real("daily_limit_usd").notNull().default(50),
  currentSpendUsd: real("current_spend_usd").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

export type ConfigBudget = typeof configBudgets.$inferSelect;
export type NewConfigBudget = typeof configBudgets.$inferInsert;

// ---------------------------------------------------------------------------
// Audit Ledger (append-only — enforced by DB trigger)
// ---------------------------------------------------------------------------

export const auditLedger = pgTable("audit_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventType: text("event_type").notNull(),
  toolName: text("tool_name"),
  toolInput: jsonb("tool_input"),
  toolOutput: jsonb("tool_output"),
  taskId: uuid("task_id").notNull(),
  agentId: text("agent_id").notNull(),
  userId: text("user_id").notNull(),
  threadId: text("thread_id"),
  tier: integer("tier").notNull(),
  outcome: text("outcome"),
  warningCode: text("warning_code"),
  timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_audit_ledger_task_id").on(table.taskId),
  index("idx_audit_ledger_timestamp").on(table.timestamp),
  index("idx_audit_ledger_event_type").on(table.eventType),
]);

export type AuditLedgerEntry = typeof auditLedger.$inferSelect;
export type NewAuditLedgerEntry = typeof auditLedger.$inferInsert;

// ---------------------------------------------------------------------------
// Pending Approvals
// ---------------------------------------------------------------------------

export const pendingApprovals = pgTable("pending_approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolCall: jsonb("tool_call").notNull(),
  tier: integer("tier").notNull(),
  taskId: uuid("task_id").notNull(),
  agentId: text("agent_id").notNull(),
  requestedBy: text("requested_by").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("pending"),
  requiredApprovers: jsonb("required_approvers").notNull().default([]),
  approvals: jsonb("approvals").notNull().default([]),
  agentReasoning: text("agent_reasoning"),
  rollbackPlan: text("rollback_plan"),
  estimatedImpact: text("estimated_impact"),
  supportingEvidence: jsonb("supporting_evidence"),
  resolvedBy: text("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionReason: text("resolution_reason"),
}, (table) => [
  index("idx_pending_approvals_status").on(table.status),
  index("idx_pending_approvals_task_id").on(table.taskId),
  index("idx_pending_approvals_expires").on(table.expiresAt),
]);

export type PendingApproval = typeof pendingApprovals.$inferSelect;
export type NewPendingApproval = typeof pendingApprovals.$inferInsert;

// ---------------------------------------------------------------------------
// Tool Embeddings (pgvector)
// ---------------------------------------------------------------------------

export const toolEmbeddings = pgTable("tool_embeddings", {
  id: serial("id").primaryKey(),
  toolName: text("tool_name").notNull().unique(),
  description: text("description").notNull(),
  domain: text("domain").notNull(),
  embedding: text("embedding"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type ToolEmbedding = typeof toolEmbeddings.$inferSelect;
export type NewToolEmbedding = typeof toolEmbeddings.$inferInsert;

// ---------------------------------------------------------------------------
// Skills V2 (replaces deep_system_skills + deep_user_skills)
// ---------------------------------------------------------------------------

export const skillsV2 = pgTable("skills_v2", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  content: text("content").notNull(),
  type: text("type").notNull(),
  domain: text("domain").notNull(),
  version: integer("version").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by").notNull().default("system"),
  createdByUserId: text("created_by_user_id"),
  useCount: integer("use_count").notNull().default(0),
  accuracyFeedback: real("accuracy_feedback"),
  corroborationCount: integer("corroboration_count").notNull().default(0),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  tags: jsonb("tags").notNull().default([]),
  embedding: text("embedding"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_skills_v2_domain").on(table.domain),
  index("idx_skills_v2_type").on(table.type),
  index("idx_skills_v2_created_by").on(table.createdBy),
  uniqueIndex("idx_skills_v2_name_version").on(table.name, table.version),
]);

export type SkillV2 = typeof skillsV2.$inferSelect;
export type NewSkillV2 = typeof skillsV2.$inferInsert;

// ---------------------------------------------------------------------------
// Insight Vault (L4 institutional memory)
// ---------------------------------------------------------------------------

export const insightVault = pgTable("insight_vault", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  content: text("content").notNull(),
  insightType: text("insight_type").notNull(),
  domain: text("domain").notNull(),
  affectedStations: jsonb("affected_stations").notNull().default([]),
  affectedShifts: jsonb("affected_shifts").notNull().default([]),
  sourceTasks: jsonb("source_tasks").notNull().default([]),
  evidenceStrength: text("evidence_strength").notNull().default("weak"),
  firstObservedAt: timestamp("first_observed_at", { withTimezone: true }).defaultNow().notNull(),
  lastCorroboratedAt: timestamp("last_corroborated_at", { withTimezone: true }),
  corroborationCount: integer("corroboration_count").notNull().default(0),
  verificationStatus: text("verification_status").notNull().default("pending"),
  verifiedBy: text("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  validFrom: timestamp("valid_from", { withTimezone: true }),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  isEvergreen: boolean("is_evergreen").notNull().default(true),
  tags: jsonb("tags").notNull().default([]),
  embedding: text("embedding"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_insight_vault_domain").on(table.domain),
  index("idx_insight_vault_type").on(table.insightType),
  index("idx_insight_vault_status").on(table.verificationStatus),
]);

export type InsightVaultEntry = typeof insightVault.$inferSelect;
export type NewInsightVaultEntry = typeof insightVault.$inferInsert;

// ---------------------------------------------------------------------------
// Trigger Definitions (Nerve System)
// ---------------------------------------------------------------------------

export const triggerDefinitions = pgTable("trigger_definitions", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description").notNull(),
  createdBy: text("created_by").notNull().default("system"),
  createdByUserId: text("created_by_user_id"),
  isActive: boolean("is_active").notNull().default(true),
  condition: jsonb("condition").notNull(),
  action: jsonb("action").notNull(),
  cooldownMinutes: integer("cooldown_minutes").notNull().default(60),
  lastFiredAt: timestamp("last_fired_at", { withTimezone: true }),
  notifyPersonas: jsonb("notify_personas").notNull().default([]),
  notifyChannels: jsonb("notify_channels").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_trigger_definitions_active").on(table.isActive),
]);

export type TriggerDefinition = typeof triggerDefinitions.$inferSelect;
export type NewTriggerDefinition = typeof triggerDefinitions.$inferInsert;

// ---------------------------------------------------------------------------
// Trigger Fire Log
// ---------------------------------------------------------------------------

export const triggerFireLog = pgTable("trigger_fire_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  triggerId: uuid("trigger_id").notNull(),
  triggerName: text("trigger_name").notNull(),
  firedAt: timestamp("fired_at", { withTimezone: true }).defaultNow().notNull(),
  metricValue: real("metric_value"),
  taskId: uuid("task_id"),
  status: text("status").notNull().default("fired"),
}, (table) => [
  index("idx_trigger_fire_log_trigger_id").on(table.triggerId),
  index("idx_trigger_fire_log_fired_at").on(table.firedAt),
]);

export type TriggerFireLogEntry = typeof triggerFireLog.$inferSelect;
export type NewTriggerFireLogEntry = typeof triggerFireLog.$inferInsert;

// ---------------------------------------------------------------------------
// Workflows
// ---------------------------------------------------------------------------

export const workflows = pgTable("workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull().default("bot"),
  isActive: boolean("is_active").notNull().default(false),
  createdBy: text("created_by").notNull().default("user"),
  createdByUserId: text("created_by_user_id"),
  definition: jsonb("definition").notNull(),
  runCount: integer("run_count").notNull().default(0),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastRunStatus: text("last_run_status"),
  avgDurationMs: integer("avg_duration_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("idx_workflows_active").on(table.isActive),
  index("idx_workflows_created_by").on(table.createdByUserId),
]);

export type Workflow = typeof workflows.$inferSelect;
export type NewWorkflow = typeof workflows.$inferInsert;

// ---------------------------------------------------------------------------
// Workflow Runs
// ---------------------------------------------------------------------------

export const workflowRuns = pgTable("workflow_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowId: uuid("workflow_id").notNull(),
  triggeredBy: text("triggered_by").notNull(),
  status: text("status").notNull().default("running"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  result: jsonb("result"),
  error: text("error"),
}, (table) => [
  index("idx_workflow_runs_workflow_id").on(table.workflowId),
  index("idx_workflow_runs_status").on(table.status),
]);

export type WorkflowRun = typeof workflowRuns.$inferSelect;
export type NewWorkflowRun = typeof workflowRuns.$inferInsert;

// ---------------------------------------------------------------------------
// Notification Log
// ---------------------------------------------------------------------------

export const notificationLog = pgTable("notification_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventType: text("event_type").notNull(),
  severity: text("severity").notNull(),
  domain: text("domain"),
  taskId: uuid("task_id"),
  summary: text("summary").notNull(),
  targetPersonas: jsonb("target_personas").notNull().default([]),
  channel: text("channel").notNull(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }).defaultNow().notNull(),
  acknowledged: boolean("acknowledged").notNull().default(false),
});

export type NotificationLogEntry = typeof notificationLog.$inferSelect;
export type NewNotificationLogEntry = typeof notificationLog.$inferInsert;
