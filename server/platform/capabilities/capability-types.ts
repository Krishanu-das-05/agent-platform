export type CapabilityCategory = "tool" | "workflow" | "agent" | "connector" | "composite";

export type ExecutionType = "tool" | "workflow" | "agent" | "mcp" | "composite";

export type RiskLevel = "low" | "medium" | "high";

export interface CapabilityExecution {
  type: ExecutionType;
  target: string;
}

export interface CapabilityMetadata {
  domain?: string;
  riskLevel?: RiskLevel;
  estimatedCost?: number;
  avgExecutionMs?: number;
  reliabilityScore?: number;
}

export interface CapabilityTelemetry {
  executionCount: number;
  avgLatencyMs: number;
  successCount: number;
  failureCount: number;
  lastExecutedAt: string | null;
  lastError: string | null;
}

export interface CapabilityDefinition {
  id: string;
  name: string;
  description: string;
  category: CapabilityCategory;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  tags: string[];
  execution: CapabilityExecution;
  metadata: CapabilityMetadata;
}

export interface CapabilityRecord extends CapabilityDefinition {
  embedding: number[];
  telemetry: CapabilityTelemetry;
  registeredAt: string;
}

export interface CapabilitySearchResult {
  capability: CapabilityRecord;
  score: number;
}

export interface CapabilityExecutionResult {
  success: boolean;
  data: unknown;
  durationMs: number;
  error?: string;
}
