import type { CapabilitySearchResult } from "../capabilities/capability-types";
import type { PlanStep, ExecutionPlan } from "./planner-types";

export interface StrategyInput {
  objective: string;
  capabilities: CapabilitySearchResult[];
  taskType: string;
  maxSteps: number;
}

export function buildExecutionStrategy(input: StrategyInput): ExecutionPlan {
  const { objective, capabilities, maxSteps } = input;

  if (capabilities.length === 0) {
    return {
      objective,
      steps: [],
      estimatedDurationMs: 0,
      confidence: 0,
      reasoning: "No relevant capabilities found for this objective.",
    };
  }

  const ranked = rankCapabilities(capabilities);
  const steps = sequenceCapabilities(ranked, maxSteps);
  const estimatedDurationMs = steps.reduce((sum, s) => sum + (s.estimatedMs || 5000), 0);

  const avgReliability = steps.length > 0
    ? steps.reduce((sum, s) => sum + (s.reliability || 0.8), 0) / steps.length
    : 0;

  return {
    objective,
    steps,
    estimatedDurationMs,
    confidence: Math.min(avgReliability, 0.95),
    reasoning: buildReasoning(steps, objective),
  };
}

function rankCapabilities(capabilities: CapabilitySearchResult[]): CapabilitySearchResult[] {
  return capabilities
    .map((c) => ({
      ...c,
      compositeScore: computeCompositeScore(c),
    }))
    .sort((a, b) => b.compositeScore - a.compositeScore);
}

function computeCompositeScore(cap: CapabilitySearchResult): number {
  const semanticWeight = 0.4;
  const reliabilityWeight = 0.3;
  const latencyWeight = 0.15;
  const riskWeight = 0.15;

  const semantic = cap.score;
  const reliability = cap.capability.metadata.reliabilityScore ?? 0.8;

  const avgMs = cap.capability.metadata.avgExecutionMs ?? 10000;
  const latencyScore = Math.max(0, 1 - avgMs / 60000);

  const riskMap: Record<string, number> = { low: 1, medium: 0.7, high: 0.4 };
  const riskScore = riskMap[cap.capability.metadata.riskLevel || "low"] ?? 0.7;

  return (
    semantic * semanticWeight +
    reliability * reliabilityWeight +
    latencyScore * latencyWeight +
    riskScore * riskWeight
  );
}

function sequenceCapabilities(
  ranked: CapabilitySearchResult[],
  maxSteps: number
): PlanStep[] {
  const steps: PlanStep[] = [];
  const selected = new Set<string>();

  // Phase 1: Select primary capabilities (diverse categories preferred)
  const categoryBuckets = new Map<string, CapabilitySearchResult[]>();
  for (const cap of ranked) {
    const cat = cap.capability.category;
    if (!categoryBuckets.has(cat)) categoryBuckets.set(cat, []);
    categoryBuckets.get(cat)!.push(cap);
  }

  // Take the best from each category first, then fill remaining slots
  for (const [, bucket] of categoryBuckets) {
    if (steps.length >= maxSteps) break;
    const best = bucket[0];
    if (!selected.has(best.capability.id)) {
      steps.push(capabilityToStep(best, steps));
      selected.add(best.capability.id);
    }
  }

  // Fill remaining with top-ranked regardless of category
  for (const cap of ranked) {
    if (steps.length >= maxSteps) break;
    if (selected.has(cap.capability.id)) continue;
    steps.push(capabilityToStep(cap, steps));
    selected.add(cap.capability.id);
  }

  // Phase 2: Assign dependencies (sequential for now — agents after tools)
  assignDependencies(steps);

  // Phase 3: Assign fallbacks where possible
  assignFallbacks(steps, ranked, selected);

  return steps;
}

function capabilityToStep(cap: CapabilitySearchResult, existing: PlanStep[]): PlanStep {
  return {
    capabilityId: cap.capability.id,
    capabilityName: cap.capability.name,
    reason: cap.capability.description,
    dependsOn: [],
    estimatedMs: cap.capability.metadata.avgExecutionMs || 5000,
    reliability: cap.capability.metadata.reliabilityScore ?? 0.8,
    riskLevel: cap.capability.metadata.riskLevel || "low",
  };
}

function assignDependencies(steps: PlanStep[]): void {
  const toolSteps = steps.filter((s) => s.capabilityId.startsWith("tool:"));
  const agentSteps = steps.filter((s) => s.capabilityId.startsWith("agent:"));
  const workflowSteps = steps.filter((s) => s.capabilityId.startsWith("workflow:"));

  // Agents depend on tools completing first (they synthesize tool outputs)
  for (const agent of agentSteps) {
    agent.dependsOn = toolSteps.map((t) => t.capabilityId);
  }

  // Workflows depend on tools completing first
  for (const wf of workflowSteps) {
    wf.dependsOn = toolSteps.map((t) => t.capabilityId);
  }
}

function assignFallbacks(
  steps: PlanStep[],
  ranked: CapabilitySearchResult[],
  selected: Set<string>
): void {
  for (const step of steps) {
    if ((step.reliability ?? 1) >= 0.9) continue;

    const sameCategoryCaps = ranked.filter(
      (c) =>
        c.capability.category === getCategoryFromId(step.capabilityId) &&
        !selected.has(c.capability.id) &&
        c.capability.id !== step.capabilityId
    );

    if (sameCategoryCaps.length > 0) {
      step.fallbackCapabilityId = sameCategoryCaps[0].capability.id;
    }
  }
}

function getCategoryFromId(id: string): string {
  const prefix = id.split(":")[0];
  return prefix === "mcp" ? "connector" : prefix;
}

function buildReasoning(steps: PlanStep[], objective: string): string {
  if (steps.length === 0) return "No execution strategy could be formed.";

  const parts = steps.map((s, i) =>
    `${i + 1}. ${s.capabilityName} — ${s.reason.substring(0, 100)}`
  );

  return `Strategy for "${objective.substring(0, 80)}":\n${parts.join("\n")}`;
}
