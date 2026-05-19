import type { ExecutionGraphState } from "../planner/planner-types";
import type { SurvivabilityScore } from "../watchers/watcher-types";

export interface OperationalMetrics {
  activeGraphs: number;
  completedGraphs: number;
  failedGraphs: number;
  totalNodesExecuted: number;
  totalInterventions: number;
  avgSurvivability: number;
  avgExecutionTimeMs: number;
  replanRate: number;
  uptimeSince: string;
}

export interface AgentOperationalState {
  agentId: string;
  status: "idle" | "executing" | "paused" | "failed";
  currentTaskId: string | null;
  currentGraphId: string | null;
  lastActivityAt: string;
  executionCount: number;
  successRate: number;
  avgDurationMs: number;
}

export interface SystemHealthIndicator {
  component: string;
  status: "healthy" | "degraded" | "down";
  latencyMs: number;
  lastChecked: string;
  detail?: string;
}

export class OperationalStateLayer {
  private agentStates = new Map<string, AgentOperationalState>();
  private healthIndicators: SystemHealthIndicator[] = [];
  private metrics: OperationalMetrics;
  private graphExecutionLog: Array<{ graphId: string; success: boolean; durationMs: number; replanCount: number }> = [];
  private maxLog = 200;

  constructor() {
    this.metrics = {
      activeGraphs: 0,
      completedGraphs: 0,
      failedGraphs: 0,
      totalNodesExecuted: 0,
      totalInterventions: 0,
      avgSurvivability: 1.0,
      avgExecutionTimeMs: 0,
      replanRate: 0,
      uptimeSince: new Date().toISOString(),
    };
  }

  recordGraphStarted(graphId: string, agentId: string, taskId: string): void {
    this.metrics.activeGraphs++;

    const agent = this.getOrCreateAgent(agentId);
    agent.status = "executing";
    agent.currentTaskId = taskId;
    agent.currentGraphId = graphId;
    agent.lastActivityAt = new Date().toISOString();
  }

  recordGraphCompleted(graphId: string, agentId: string, durationMs: number, replanCount: number): void {
    this.metrics.activeGraphs = Math.max(0, this.metrics.activeGraphs - 1);
    this.metrics.completedGraphs++;

    this.graphExecutionLog.push({ graphId, success: true, durationMs, replanCount });
    if (this.graphExecutionLog.length > this.maxLog) {
      this.graphExecutionLog = this.graphExecutionLog.slice(-this.maxLog);
    }
    this.recomputeMetrics();

    const agent = this.getOrCreateAgent(agentId);
    agent.status = "idle";
    agent.currentTaskId = null;
    agent.currentGraphId = null;
    agent.executionCount++;
    agent.lastActivityAt = new Date().toISOString();
    this.recomputeAgentStats(agent);
  }

  recordGraphFailed(graphId: string, agentId: string, durationMs: number, replanCount: number): void {
    this.metrics.activeGraphs = Math.max(0, this.metrics.activeGraphs - 1);
    this.metrics.failedGraphs++;

    this.graphExecutionLog.push({ graphId, success: false, durationMs, replanCount });
    if (this.graphExecutionLog.length > this.maxLog) {
      this.graphExecutionLog = this.graphExecutionLog.slice(-this.maxLog);
    }
    this.recomputeMetrics();

    const agent = this.getOrCreateAgent(agentId);
    agent.status = "idle";
    agent.currentTaskId = null;
    agent.currentGraphId = null;
    agent.executionCount++;
    agent.lastActivityAt = new Date().toISOString();
    this.recomputeAgentStats(agent);
  }

  recordNodeExecuted(): void {
    this.metrics.totalNodesExecuted++;
  }

  recordIntervention(): void {
    this.metrics.totalInterventions++;
  }

  updateSurvivability(score: SurvivabilityScore): void {
    const alpha = 0.2;
    this.metrics.avgSurvivability = this.metrics.avgSurvivability * (1 - alpha) + score.overall * alpha;
  }

  updateHealthIndicator(component: string, status: SystemHealthIndicator["status"], latencyMs: number, detail?: string): void {
    const existing = this.healthIndicators.find((h) => h.component === component);
    if (existing) {
      existing.status = status;
      existing.latencyMs = latencyMs;
      existing.lastChecked = new Date().toISOString();
      existing.detail = detail;
    } else {
      this.healthIndicators.push({
        component,
        status,
        latencyMs,
        lastChecked: new Date().toISOString(),
        detail,
      });
    }
  }

  getMetrics(): OperationalMetrics {
    return { ...this.metrics };
  }

  getAgentStates(): AgentOperationalState[] {
    return [...this.agentStates.values()];
  }

  getAgentState(agentId: string): AgentOperationalState | null {
    return this.agentStates.get(agentId) || null;
  }

  getHealthIndicators(): SystemHealthIndicator[] {
    return [...this.healthIndicators];
  }

  getSystemStatus(): "healthy" | "degraded" | "down" {
    if (this.healthIndicators.some((h) => h.status === "down")) return "down";
    if (this.healthIndicators.some((h) => h.status === "degraded")) return "degraded";
    if (this.metrics.avgSurvivability < 0.3) return "degraded";
    return "healthy";
  }

  private getOrCreateAgent(agentId: string): AgentOperationalState {
    let agent = this.agentStates.get(agentId);
    if (!agent) {
      agent = {
        agentId,
        status: "idle",
        currentTaskId: null,
        currentGraphId: null,
        lastActivityAt: new Date().toISOString(),
        executionCount: 0,
        successRate: 1.0,
        avgDurationMs: 0,
      };
      this.agentStates.set(agentId, agent);
    }
    return agent;
  }

  private recomputeMetrics(): void {
    const log = this.graphExecutionLog;
    if (log.length === 0) return;

    this.metrics.avgExecutionTimeMs = log.reduce((sum, e) => sum + e.durationMs, 0) / log.length;
    const replanned = log.filter((e) => e.replanCount > 0).length;
    this.metrics.replanRate = replanned / log.length;
  }

  private recomputeAgentStats(agent: AgentOperationalState): void {
    const agentLogs = this.graphExecutionLog.filter((_, i) => i >= this.graphExecutionLog.length - 20);
    if (agentLogs.length === 0) return;
    agent.successRate = agentLogs.filter((l) => l.success).length / agentLogs.length;
    agent.avgDurationMs = agentLogs.reduce((sum, l) => sum + l.durationMs, 0) / agentLogs.length;
  }
}

let instance: OperationalStateLayer | null = null;

export function getOperationalState(): OperationalStateLayer {
  if (!instance) {
    instance = new OperationalStateLayer();
  }
  return instance;
}
