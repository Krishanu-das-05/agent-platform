import type { DeepResponseBlock } from "@shared/schema";

// ---------------------------------------------------------------------------
// Core Enums + Literals (Platform-level — domain-agnostic)
// ---------------------------------------------------------------------------

export type TaskType =
  | "conversational_query"
  | "deep_investigation"
  | "subagent_investigation"
  | "background_monitor"
  | "scorecard_precompute"
  | "workflow_execution"
  | "case_file_build"
  | "skill_synthesis"
  | "shift_report_generation";

export type TaskStatus =
  | "queued"
  | "running"
  | "paused"
  | "waiting_approval"
  | "done"
  | "failed"
  | "cancelled";

export type ActionTier = 0 | 1 | 2;

export type ModelPreset = "standard" | "advanced";

// ---------------------------------------------------------------------------
// Tool System
// ---------------------------------------------------------------------------

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  metadata?: {
    rollbackPlan?: string;
    reason?: string;
  };
}

export interface ToolResult {
  success: boolean;
  type: "sql_result" | "lookup_result" | "artifact" | "error";
  data: unknown;
  rowCount?: number;
  durationMs: number;
  error?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  tier: ActionTier;
  domain: string;
  allowedAgents: string[];
  execute: (input: Record<string, unknown>) => Promise<ToolResult>;
}

// ---------------------------------------------------------------------------
// Runtime State
// ---------------------------------------------------------------------------

export interface RuntimeState {
  taskId: string;
  taskType: TaskType;
  objective: string;
  iteration: number;
  maxIterations: number;
  status: TaskStatus;
  confidence: number;
  startedAt: string;
  lastActivityAt: string;
  agentId: string;
  userId: string;
  threadId: string;
  parentTaskId?: string;
  modelPreset: ModelPreset;
}

export interface RuntimeResult {
  taskId: string;
  status: "done" | "failed" | "cancelled";
  summary: string;
  blocks: DeepResponseBlock[] | null;
  confidence: number;
  totalIterations: number;
  durationMs: number;
  findings: Finding[];
  followUpQuestions?: string[];
}

export interface Finding {
  type: "causal_pattern" | "correlation" | "baseline_deviation" | "data_point" | "hypothesis";
  content: string;
  confidence: number;
  supportingQueries: string[];
}

// ---------------------------------------------------------------------------
// User Context (from frontend UI state)
// ---------------------------------------------------------------------------

export interface UserContext {
  selectedDay: string | null;
  selectedStation: string | null;
  selectedType: string | null;
  selectedHour: number | null;
  dateRange: { from: string; to: string } | null;
  currentPage: string | null;
  language: string;
}

// ---------------------------------------------------------------------------
// Governance
// ---------------------------------------------------------------------------

export type GateAction = "allow" | "block" | "escalate";

export interface GateDecision {
  action: GateAction;
  tier: ActionTier;
  reason?: string;
  approvalId?: string;
  escalationType?: "agent_inbox";
  requiredApprovers?: string[];
}

export interface ApprovalDecision {
  decision: "approve" | "reject" | "modify";
  userId: string;
  reason?: string;
  modification?: Partial<ToolCall>;
}

// ---------------------------------------------------------------------------
// Task Configuration
// ---------------------------------------------------------------------------

export interface TaskConfig {
  maxIterations: number;
  timeoutMs: number;
  maxTier: ActionTier;
  confidenceThreshold: number;
  checkpointOfferThreshold: number;
  checkpointOfferAfterIterations: number;
}

// ---------------------------------------------------------------------------
// Subagent
// ---------------------------------------------------------------------------

export interface SubagentResult {
  agentId: string;
  specialization: string;
  findings: Finding[];
  summary: string;
  confidence: number;
  iterationsUsed: number;
  durationMs: number;
  error?: string;
}

// ---------------------------------------------------------------------------
// WebSocket Protocol
// ---------------------------------------------------------------------------

export type ClientMessage =
  | { type: "start_task"; threadId: string; objective: string; taskType: TaskType; userContext: UserContext; modelPreset: ModelPreset; mode?: "agent" | "workflow" | "hybrid"; workflowId?: string }
  | { type: "approve_action"; taskId: string; approvalId: string; decision: "approve" | "reject" | "modify"; modification?: string }
  | { type: "pause_task"; taskId: string }
  | { type: "cancel_task"; taskId: string }
  | { type: "checkpoint_accept"; taskId: string };
