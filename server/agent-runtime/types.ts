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

// Domain-agnostic type aliases — actual specialist names come from the active domain config
export type ToolDomain = string;

export type AgentSpecialization = string;
