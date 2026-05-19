import type { GraphNode, ExecutionGraphState } from "../planner/planner-types";
import type { CapabilityRecord } from "../capabilities/capability-types";

export type WatcherEventType =
  | "node_pre_execute"
  | "node_post_execute"
  | "node_failed"
  | "node_retry"
  | "graph_started"
  | "graph_completed"
  | "graph_failed"
  | "graph_replanning"
  | "approval_requested"
  | "approval_resolved"
  | "policy_violation"
  | "intervention_applied";

export type InterventionType =
  | "pause"
  | "halt"
  | "inject_approval"
  | "reroute"
  | "downgrade"
  | "trigger_replan"
  | "isolate_node"
  | "skip_node";

export type PolicyDecision = "allow" | "modify" | "pause" | "reject" | "escalate";

export type SurvivabilityLevel = "safe" | "warning" | "degraded" | "blocked" | "retry_loop";

export interface WatcherEvent {
  type: WatcherEventType;
  timestamp: string;
  graphId: string;
  taskId: string;
  nodeId?: string;
  capability?: CapabilityRecord;
  graphState: ExecutionGraphState;
  metadata?: Record<string, unknown>;
}

export interface Intervention {
  id: string;
  type: InterventionType;
  watcherId: string;
  graphId: string;
  nodeId: string | null;
  reason: string;
  appliedAt: string;
  resolvedAt: string | null;
  metadata?: Record<string, unknown>;
}

export interface PolicyRule {
  id: string;
  name: string;
  description: string;
  priority: number;
  enabled: boolean;
  evaluate: (context: PolicyContext) => PolicyEvaluation;
}

export interface PolicyContext {
  capabilityId: string;
  capability: CapabilityRecord | null;
  graphState: ExecutionGraphState;
  node: GraphNode;
  executionHistory: ExecutionHistoryEntry[];
  budgetRemaining?: number;
}

export interface PolicyEvaluation {
  decision: PolicyDecision;
  reason: string;
  modification?: Record<string, unknown>;
  escalationRequired?: boolean;
}

export interface ExecutionHistoryEntry {
  capabilityId: string;
  timestamp: string;
  success: boolean;
  durationMs: number;
}

export interface SurvivabilityScore {
  overall: number;
  delegationGap: number;
  policyCompliance: number;
  executionHealth: number;
  retryRatio: number;
  level: SurvivabilityLevel;
}

export interface TrustScore {
  capabilityId: string;
  trust: number;
  safetyRating: number;
  reliabilityHistory: number;
  riskClassification: "safe" | "monitored" | "restricted" | "blocked";
  lastUpdated: string;
}

export interface WatcherDefinition {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  priority: number;
  events: WatcherEventType[];
  handler: (event: WatcherEvent) => Promise<Intervention | null>;
}

export interface WatcherSnapshot {
  graphId: string;
  taskId: string;
  timestamp: string;
  graphState: ExecutionGraphState;
  interventions: Intervention[];
  policyDecisions: PolicyEvaluation[];
  survivabilityScore: SurvivabilityScore;
}
