import { v4 as uuidv4 } from "uuid";
import type {
  WatcherEvent,
  WatcherEventType,
  Intervention,
  InterventionType,
  WatcherDefinition,
  WatcherSnapshot,
  SurvivabilityScore,
  SurvivabilityLevel,
} from "./watcher-types";
import type { ExecutionGraphState, GraphNode } from "../planner/planner-types";
import { getPolicyEngine } from "./policy-engine";

export class WatcherRuntime {
  private watchers: WatcherDefinition[] = [];
  private interventions: Intervention[] = [];
  private snapshots: WatcherSnapshot[] = [];
  private eventLog: WatcherEvent[] = [];
  private maxEventLog = 500;
  private maxSnapshots = 50;
  private listeners = new Map<string, Array<(event: WatcherEvent) => void>>();

  registerWatcher(watcher: WatcherDefinition): void {
    this.watchers.push(watcher);
    this.watchers.sort((a, b) => b.priority - a.priority);
  }

  unregisterWatcher(id: string): boolean {
    const idx = this.watchers.findIndex((w) => w.id === id);
    if (idx >= 0) {
      this.watchers.splice(idx, 1);
      return true;
    }
    return false;
  }

  enableWatcher(id: string): void {
    const w = this.watchers.find((w) => w.id === id);
    if (w) w.enabled = true;
  }

  disableWatcher(id: string): void {
    const w = this.watchers.find((w) => w.id === id);
    if (w) w.enabled = false;
  }

  getWatchers(): WatcherDefinition[] {
    return [...this.watchers];
  }

  getInterventions(graphId?: string): Intervention[] {
    if (graphId) return this.interventions.filter((i) => i.graphId === graphId);
    return [...this.interventions];
  }

  getSnapshots(graphId?: string): WatcherSnapshot[] {
    if (graphId) return this.snapshots.filter((s) => s.graphId === graphId);
    return [...this.snapshots];
  }

  async emit(event: WatcherEvent): Promise<Intervention | null> {
    this.eventLog.push(event);
    if (this.eventLog.length > this.maxEventLog) {
      this.eventLog = this.eventLog.slice(-this.maxEventLog);
    }

    const typeListeners = this.listeners.get(event.type);
    if (typeListeners) {
      for (const listener of typeListeners) {
        listener(event);
      }
    }

    const allListeners = this.listeners.get("*");
    if (allListeners) {
      for (const listener of allListeners) {
        listener(event);
      }
    }

    const activeWatchers = this.watchers.filter(
      (w) => w.enabled && w.events.includes(event.type)
    );

    for (const watcher of activeWatchers) {
      try {
        const intervention = await watcher.handler(event);
        if (intervention) {
          intervention.id = uuidv4();
          intervention.watcherId = watcher.id;
          intervention.appliedAt = new Date().toISOString();
          this.interventions.push(intervention);
          return intervention;
        }
      } catch {}
    }

    return null;
  }

  on(eventType: WatcherEventType | "*", listener: (event: WatcherEvent) => void): () => void {
    const existing = this.listeners.get(eventType) || [];
    existing.push(listener);
    this.listeners.set(eventType, existing);
    return () => {
      const list = this.listeners.get(eventType);
      if (list) {
        const idx = list.indexOf(listener);
        if (idx >= 0) list.splice(idx, 1);
      }
    };
  }

  resolveIntervention(interventionId: string): void {
    const intervention = this.interventions.find((i) => i.id === interventionId);
    if (intervention) {
      intervention.resolvedAt = new Date().toISOString();
    }
  }

  computeSurvivability(graphState: ExecutionGraphState): SurvivabilityScore {
    const nodes = graphState.nodes;
    const total = nodes.length || 1;
    const completed = nodes.filter((n) => n.state === "completed").length;
    const failed = nodes.filter((n) => n.state === "failed").length;
    const retrying = nodes.filter((n) => n.state === "retrying").length;

    const executionHealth = completed / total;
    const retryRatio = (retrying + failed) / total;

    const policyEngine = getPolicyEngine();
    const trustScores = policyEngine.getAllTrustScores();
    const avgTrust = trustScores.length > 0
      ? trustScores.reduce((sum, t) => sum + t.trust, 0) / trustScores.length
      : 0.8;
    const policyCompliance = avgTrust;

    const delegationGap = this.computeDelegationGap(nodes);

    const overall = (
      executionHealth * 0.35 +
      policyCompliance * 0.25 +
      (1 - retryRatio) * 0.2 +
      (1 - delegationGap) * 0.2
    );

    const level = this.classifySurvivability(overall, retryRatio);

    return { overall, delegationGap, policyCompliance, executionHealth, retryRatio, level };
  }

  takeSnapshot(graphId: string, taskId: string, graphState: ExecutionGraphState): WatcherSnapshot {
    const snapshot: WatcherSnapshot = {
      graphId,
      taskId,
      timestamp: new Date().toISOString(),
      graphState,
      interventions: this.interventions.filter((i) => i.graphId === graphId),
      policyDecisions: [],
      survivabilityScore: this.computeSurvivability(graphState),
    };

    this.snapshots.push(snapshot);
    if (this.snapshots.length > this.maxSnapshots) {
      this.snapshots = this.snapshots.slice(-this.maxSnapshots);
    }

    return snapshot;
  }

  getEventLog(): WatcherEvent[] {
    return [...this.eventLog];
  }

  private computeDelegationGap(nodes: GraphNode[]): number {
    const agentNodes = nodes.filter((n) => n.type === "agent");
    if (agentNodes.length === 0) return 0;
    const failedAgents = agentNodes.filter((n) => n.state === "failed").length;
    return failedAgents / agentNodes.length;
  }

  private classifySurvivability(overall: number, retryRatio: number): SurvivabilityLevel {
    if (retryRatio > 0.6) return "retry_loop";
    if (overall >= 0.8) return "safe";
    if (overall >= 0.6) return "warning";
    if (overall >= 0.3) return "degraded";
    return "blocked";
  }
}

let instance: WatcherRuntime | null = null;

export function getWatcherRuntime(): WatcherRuntime {
  if (!instance) {
    instance = new WatcherRuntime();
  }
  return instance;
}
