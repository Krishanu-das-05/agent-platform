import type { ActionTier } from "./runtime-types";

// ---------------------------------------------------------------------------
// DomainConfig — The contract between Platform and Domain layers
// ---------------------------------------------------------------------------

export interface DataSourceConfig {
  name: string;
  tables: string[];
  connectionKey?: string;
}

export interface DomainToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  tier: ActionTier;
  domain: string;
  allowedAgents: string[];
  execute: (input: Record<string, unknown>) => Promise<DomainToolResult>;
}

export interface DomainToolResult {
  success: boolean;
  type: "sql_result" | "lookup_result" | "artifact" | "error";
  data: unknown;
  rowCount?: number;
  durationMs: number;
  error?: string;
}

export interface SpecialistConfig {
  specialization: string;
  label: string;
  systemPromptPreamble: string;
  domainRules: string;
  allowedTools: string[];
  maxIterations: number;
  timeoutMs: number;
}

export interface PersonaConfig {
  type: string;
  label: string;
  defaultView: string;
  defaultTimeRange: string;
  visibleMetrics: string[];
  alertThresholds: Record<string, number>;
  inboxFilters: string[];
  accentColor: string;
  tier1AutoApprove: boolean;
  dashboardWidgets: string[];
}

export interface TierMapEntry {
  toolName: string;
  tier: ActionTier;
}

export interface DomainConfig {
  name: string;
  dataSources: DataSourceConfig[];
  toolDefinitions: DomainToolDefinition[];
  specialistConfigs: Record<string, SpecialistConfig>;
  personaConfigs: Record<string, PersonaConfig>;
  validPersonas: string[];
  defaultPersona: string;
  tierMap: TierMapEntry[];
  agentClassifier?: (objective: string) => string;
  skillsDirectory?: string;
}
