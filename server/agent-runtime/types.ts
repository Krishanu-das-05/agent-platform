// Re-exports from platform types — all consumers continue to import from here
export {
  type TaskType,
  type TaskStatus,
  type ActionTier,
  type ModelPreset,
  type ToolCall,
  type ToolResult,
  type ToolDefinition,
  type RuntimeState,
  type RuntimeResult,
  type Finding,
  type UserContext,
  type GateAction,
  type GateDecision,
  type ApprovalDecision,
  type TaskConfig,
  type SubagentResult,
  type ClientMessage,
} from "../platform/types/runtime-types";

// Domain-specific type aliases kept here for backward compat
export type ToolDomain =
  | "kpi"
  | "downtime"
  | "screw"
  | "orders"
  | "faults"
  | "system"
  | "cross_domain";

export type AgentSpecialization =
  | "kpi_analyst"
  | "downtime_analyst"
  | "mrs_analyst"
  | "quality_analyst"
  | "orchestrator";
