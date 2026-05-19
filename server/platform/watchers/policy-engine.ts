import type {
  PolicyRule,
  PolicyContext,
  PolicyEvaluation,
  PolicyDecision,
  TrustScore,
} from "./watcher-types";
import type { CapabilityRecord } from "../capabilities/capability-types";
import { getCapabilityRegistry } from "../capabilities/capability-registry";

const DEFAULT_POLICIES: PolicyRule[] = [
  {
    id: "capability-allowlist",
    name: "Capability Allowlist",
    description: "Block capabilities not in the registry",
    priority: 100,
    enabled: true,
    evaluate: (ctx) => {
      if (!ctx.capability) {
        return { decision: "reject", reason: `Unknown capability: ${ctx.capabilityId}` };
      }
      return { decision: "allow", reason: "Capability is registered" };
    },
  },
  {
    id: "risk-threshold",
    name: "Risk Threshold",
    description: "Escalate high-risk capabilities for approval",
    priority: 90,
    enabled: true,
    evaluate: (ctx) => {
      if (ctx.capability?.metadata.riskLevel === "high") {
        return {
          decision: "escalate",
          reason: `High-risk capability: ${ctx.capabilityId}`,
          escalationRequired: true,
        };
      }
      return { decision: "allow", reason: "Risk acceptable" };
    },
  },
  {
    id: "execution-cooldown",
    name: "Execution Cooldown",
    description: "Prevent rapid re-execution of same capability",
    priority: 80,
    enabled: true,
    evaluate: (ctx) => {
      const recent = ctx.executionHistory.filter(
        (h) => h.capabilityId === ctx.capabilityId &&
          Date.now() - new Date(h.timestamp).getTime() < 5000
      );
      if (recent.length >= 3) {
        return {
          decision: "pause",
          reason: `Cooldown: ${ctx.capabilityId} executed ${recent.length} times in 5s`,
        };
      }
      return { decision: "allow", reason: "No cooldown violation" };
    },
  },
  {
    id: "retry-limit",
    name: "Retry Limit",
    description: "Halt after excessive retries on same node",
    priority: 85,
    enabled: true,
    evaluate: (ctx) => {
      if (ctx.node.retries >= ctx.node.maxRetries) {
        return {
          decision: "reject",
          reason: `Retry limit reached: ${ctx.node.retries}/${ctx.node.maxRetries}`,
        };
      }
      return { decision: "allow", reason: "Within retry limits" };
    },
  },
  {
    id: "connector-restriction",
    name: "Connector Restriction",
    description: "Restrict MCP connectors without explicit registration",
    priority: 75,
    enabled: true,
    evaluate: (ctx) => {
      if (ctx.capabilityId.startsWith("mcp:") && !ctx.capability) {
        return { decision: "reject", reason: "Unregistered MCP connector" };
      }
      return { decision: "allow", reason: "Connector registered" };
    },
  },
  {
    id: "execution-budget",
    name: "Execution Budget",
    description: "Halt when graph exceeds budget",
    priority: 70,
    enabled: true,
    evaluate: (ctx) => {
      const completedNodes = ctx.graphState.nodes.filter((n) => n.state === "completed");
      const totalDuration = completedNodes.reduce((sum, n) => sum + (n.durationMs || 0), 0);
      if (totalDuration > 300_000) {
        return {
          decision: "pause",
          reason: `Execution budget exceeded: ${Math.round(totalDuration / 1000)}s total`,
        };
      }
      return { decision: "allow", reason: "Within budget" };
    },
  },
  {
    id: "reliability-gate",
    name: "Reliability Gate",
    description: "Warn on unreliable capabilities",
    priority: 65,
    enabled: true,
    evaluate: (ctx) => {
      const reliability = ctx.capability?.metadata.reliabilityScore;
      if (reliability !== undefined && reliability < 0.3) {
        return {
          decision: "modify",
          reason: `Low reliability (${Math.round(reliability * 100)}%) — suggest alternative`,
          modification: { downgradeToFallback: true },
        };
      }
      return { decision: "allow", reason: "Reliability acceptable" };
    },
  },
];

export class PolicyEngine {
  private rules: PolicyRule[] = [];
  private trustScores = new Map<string, TrustScore>();
  private executionHistory: Array<{ capabilityId: string; timestamp: string; success: boolean; durationMs: number }> = [];
  private maxHistorySize = 200;

  constructor() {
    this.rules = [...DEFAULT_POLICIES];
  }

  addRule(rule: PolicyRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => b.priority - a.priority);
  }

  removeRule(id: string): boolean {
    const idx = this.rules.findIndex((r) => r.id === id);
    if (idx >= 0) {
      this.rules.splice(idx, 1);
      return true;
    }
    return false;
  }

  enableRule(id: string): void {
    const rule = this.rules.find((r) => r.id === id);
    if (rule) rule.enabled = true;
  }

  disableRule(id: string): void {
    const rule = this.rules.find((r) => r.id === id);
    if (rule) rule.enabled = false;
  }

  getRules(): PolicyRule[] {
    return [...this.rules];
  }

  evaluate(context: PolicyContext): PolicyEvaluation {
    const trustScore = this.trustScores.get(context.capabilityId);
    if (trustScore && trustScore.riskClassification === "blocked") {
      return { decision: "reject", reason: `Capability blocked by trust model: ${context.capabilityId}` };
    }

    context.executionHistory = this.executionHistory;

    for (const rule of this.rules) {
      if (!rule.enabled) continue;
      const result = rule.evaluate(context);
      if (result.decision !== "allow") {
        return result;
      }
    }

    return { decision: "allow", reason: "All policies passed" };
  }

  recordExecution(capabilityId: string, success: boolean, durationMs: number): void {
    this.executionHistory.push({
      capabilityId,
      timestamp: new Date().toISOString(),
      success,
      durationMs,
    });

    if (this.executionHistory.length > this.maxHistorySize) {
      this.executionHistory = this.executionHistory.slice(-this.maxHistorySize);
    }

    this.updateTrust(capabilityId, success, durationMs);
  }

  getTrustScore(capabilityId: string): TrustScore | null {
    return this.trustScores.get(capabilityId) || null;
  }

  getAllTrustScores(): TrustScore[] {
    return [...this.trustScores.values()];
  }

  setTrustScore(capabilityId: string, score: TrustScore): void {
    this.trustScores.set(capabilityId, score);
  }

  private updateTrust(capabilityId: string, success: boolean, durationMs: number): void {
    let trust = this.trustScores.get(capabilityId);
    if (!trust) {
      trust = {
        capabilityId,
        trust: 0.8,
        safetyRating: 1.0,
        reliabilityHistory: 0.8,
        riskClassification: "safe",
        lastUpdated: new Date().toISOString(),
      };
    }

    const alpha = 0.1;
    trust.reliabilityHistory = trust.reliabilityHistory * (1 - alpha) + (success ? 1 : 0) * alpha;
    trust.trust = (trust.reliabilityHistory * 0.6 + trust.safetyRating * 0.4);
    trust.lastUpdated = new Date().toISOString();

    if (trust.trust < 0.3) {
      trust.riskClassification = "restricted";
    } else if (trust.trust < 0.5) {
      trust.riskClassification = "monitored";
    } else {
      trust.riskClassification = "safe";
    }

    this.trustScores.set(capabilityId, trust);
  }
}

let instance: PolicyEngine | null = null;

export function getPolicyEngine(): PolicyEngine {
  if (!instance) {
    instance = new PolicyEngine();
  }
  return instance;
}
