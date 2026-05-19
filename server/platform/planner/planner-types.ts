export type GraphNodeType =
  | "capability"
  | "workflow"
  | "agent"
  | "tool"
  | "approval"
  | "memory"
  | "branch"
  | "retry"
  | "condition";

export type GraphNodeState =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped"
  | "waiting_approval"
  | "retrying";

export type EdgeType = "dependency" | "conditional" | "temporal" | "fallback";

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  capabilityId: string | null;
  label: string;
  description: string;
  state: GraphNodeState;
  input?: Record<string, unknown>;
  output?: unknown;
  retries: number;
  maxRetries: number;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  error: string | null;
  metadata: {
    reliability?: number;
    estimatedMs?: number;
    riskLevel?: string;
    fallbackOf?: string;
  };
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  type: EdgeType;
  condition?: string;
  label?: string;
}

export interface ExecutionGraphState {
  id: string;
  taskId: string;
  objective: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  currentNodeId: string | null;
  status: "planning" | "executing" | "completed" | "failed" | "replanning";
  replanCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  totalDurationMs: number | null;
}

export interface PlanStep {
  capabilityId: string;
  capabilityName: string;
  reason: string;
  dependsOn: string[];
  fallbackCapabilityId?: string;
  estimatedMs?: number;
  reliability?: number;
  riskLevel?: string;
}

export interface ExecutionPlan {
  objective: string;
  steps: PlanStep[];
  estimatedDurationMs: number;
  confidence: number;
  reasoning: string;
}

export interface PlannerTelemetryRecord {
  planId: string;
  taskId: string;
  objective: string;
  status: "completed" | "failed" | "replanned";
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  replanCount: number;
  totalDurationMs: number;
  capabilityChain: string[];
  fallbacksUsed: number;
  createdAt: string;
}

export interface ReplanTrigger {
  reason: "execution_failed" | "confidence_drop" | "timeout" | "approval_rejected";
  failedNodeId: string;
  details: string;
}
