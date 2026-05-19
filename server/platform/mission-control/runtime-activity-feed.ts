import type { ExecutionStreamEvent } from "./execution-stream";
import type { Intervention, SurvivabilityScore } from "../watchers/watcher-types";

export type ActivityLevel = "info" | "warning" | "error" | "critical" | "success";

export interface ActivityEntry {
  id: string;
  timestamp: string;
  taskId: string;
  graphId?: string;
  nodeId?: string;
  level: ActivityLevel;
  category: "execution" | "policy" | "intervention" | "approval" | "lifecycle" | "survivability";
  title: string;
  detail: string;
  metadata?: Record<string, unknown>;
}

export interface ActivityFeedOptions {
  maxEntries?: number;
  minLevel?: ActivityLevel;
  categories?: ActivityEntry["category"][];
}

const LEVEL_PRIORITY: Record<ActivityLevel, number> = {
  info: 0,
  success: 1,
  warning: 2,
  error: 3,
  critical: 4,
};

export class RuntimeActivityFeed {
  private entries: ActivityEntry[] = [];
  private maxEntries: number;
  private entryCounter = 0;
  private listeners: Array<(entry: ActivityEntry) => void> = [];

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  ingestStreamEvent(event: ExecutionStreamEvent): void {
    const entry = this.mapToActivity(event);
    if (entry) {
      this.pushEntry(entry);
    }
  }

  ingestIntervention(taskId: string, graphId: string, intervention: Intervention): void {
    const level = this.interventionLevel(intervention.type);
    this.pushEntry({
      id: this.nextId(),
      timestamp: intervention.appliedAt,
      taskId,
      graphId,
      nodeId: intervention.nodeId || undefined,
      level,
      category: "intervention",
      title: `${intervention.type}: ${intervention.watcherId}`,
      detail: intervention.reason,
      metadata: { interventionId: intervention.id },
    });
  }

  ingestSurvivabilityChange(taskId: string, graphId: string, prev: SurvivabilityScore | null, current: SurvivabilityScore): void {
    if (!prev || prev.level === current.level) return;

    const degraded = LEVEL_PRIORITY[this.survivabilityToLevel(current.level)] >
      LEVEL_PRIORITY[this.survivabilityToLevel(prev.level)];

    if (degraded) {
      this.pushEntry({
        id: this.nextId(),
        timestamp: new Date().toISOString(),
        taskId,
        graphId,
        level: current.level === "blocked" ? "critical" : "warning",
        category: "survivability",
        title: `Survivability degraded: ${prev.level} → ${current.level}`,
        detail: `Overall: ${Math.round(current.overall * 100)}% | Health: ${Math.round(current.executionHealth * 100)}% | Retry ratio: ${Math.round(current.retryRatio * 100)}%`,
      });
    }
  }

  getEntries(options?: ActivityFeedOptions): ActivityEntry[] {
    let result = [...this.entries];
    if (options?.minLevel) {
      const minPriority = LEVEL_PRIORITY[options.minLevel];
      result = result.filter((e) => LEVEL_PRIORITY[e.level] >= minPriority);
    }
    if (options?.categories) {
      result = result.filter((e) => options.categories!.includes(e.category));
    }
    return result.slice(-(options?.maxEntries || 100));
  }

  getRecent(limit = 20): ActivityEntry[] {
    return this.entries.slice(-limit);
  }

  getByTask(taskId: string, limit = 50): ActivityEntry[] {
    return this.entries.filter((e) => e.taskId === taskId).slice(-limit);
  }

  onEntry(listener: (entry: ActivityEntry) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx >= 0) this.listeners.splice(idx, 1);
    };
  }

  clear(): void {
    this.entries = [];
  }

  private pushEntry(entry: ActivityEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
    for (const listener of this.listeners) {
      listener(entry);
    }
  }

  private nextId(): string {
    return `act-${Date.now()}-${++this.entryCounter}`;
  }

  private mapToActivity(event: ExecutionStreamEvent): ActivityEntry | null {
    switch (event.type) {
      case "task_lifecycle": {
        const action = event.data.action as string;
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          level: action === "failed" ? "error" : action === "completed" ? "success" : "info",
          category: "lifecycle",
          title: `Task ${action}`,
          detail: action === "started"
            ? `Objective: ${event.data.objective}`
            : action === "completed"
            ? `Confidence: ${Math.round((event.data.confidence as number) * 100)}%`
            : `Error: ${event.data.error}`,
        };
      }
      case "node_completed":
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          nodeId: event.nodeId,
          level: "success",
          category: "execution",
          title: `Node completed: ${event.data.toolName}`,
          detail: `Duration: ${event.data.durationMs}ms | Rows: ${event.data.rowCount}`,
        };
      case "node_failed":
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          nodeId: event.nodeId,
          level: "error",
          category: "execution",
          title: `Node failed: ${event.data.toolName}`,
          detail: `Duration: ${event.data.durationMs}ms`,
        };
      case "policy_violation":
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          level: "warning",
          category: "policy",
          title: `Policy violation: ${event.data.toolName}`,
          detail: event.data.reason as string,
        };
      case "approval_requested":
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          level: "warning",
          category: "approval",
          title: `Approval required: ${event.data.toolName}`,
          detail: (event.data.approval as { reason: string })?.reason || "Escalated",
        };
      case "watcher_intervention":
        return {
          id: this.nextId(),
          timestamp: event.timestamp,
          taskId: event.taskId,
          graphId: event.graphId,
          nodeId: event.nodeId,
          level: "warning",
          category: "intervention",
          title: `Intervention: ${event.data.interventionType}`,
          detail: event.data.reason as string,
        };
      default:
        return null;
    }
  }

  private interventionLevel(type: string): ActivityLevel {
    switch (type) {
      case "halt": return "critical";
      case "pause": case "isolate_node": return "error";
      case "trigger_replan": case "reroute": return "warning";
      default: return "info";
    }
  }

  private survivabilityToLevel(level: string): ActivityLevel {
    switch (level) {
      case "blocked": case "retry_loop": return "critical";
      case "degraded": return "error";
      case "warning": return "warning";
      default: return "info";
    }
  }
}

let instance: RuntimeActivityFeed | null = null;

export function getActivityFeed(): RuntimeActivityFeed {
  if (!instance) {
    instance = new RuntimeActivityFeed();
  }
  return instance;
}
