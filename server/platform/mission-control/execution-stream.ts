import { EventEmitter } from "events";
import type { RuntimeEvent } from "../runtime/event-emitter";
import type { ExecutionGraphState, GraphNode } from "../planner/planner-types";
import type { Intervention, WatcherEvent, SurvivabilityScore } from "../watchers/watcher-types";

export type ExecutionStreamEventType =
  | "plan_generated"
  | "plan_step_started"
  | "plan_step_completed"
  | "plan_step_failed"
  | "plan_step_retrying"
  | "plan_replan_triggered"
  | "capability_retrieved"
  | "capability_scored"
  | "node_executing"
  | "node_completed"
  | "node_failed"
  | "watcher_intervention"
  | "policy_evaluated"
  | "policy_violation"
  | "approval_requested"
  | "approval_resolved"
  | "graph_state_updated"
  | "survivability_updated"
  | "task_lifecycle";

export interface ExecutionStreamEvent {
  id: string;
  type: ExecutionStreamEventType;
  timestamp: string;
  taskId: string;
  graphId?: string;
  nodeId?: string;
  data: Record<string, unknown>;
}

export interface GraphTimeline {
  graphId: string;
  taskId: string;
  objective: string;
  events: ExecutionStreamEvent[];
  stateSnapshots: Array<{ timestamp: string; state: ExecutionGraphState }>;
  interventions: Intervention[];
  survivabilityHistory: Array<{ timestamp: string; score: SurvivabilityScore }>;
  startedAt: string;
  completedAt: string | null;
  status: "active" | "completed" | "failed" | "paused";
}

export class ExecutionStream {
  private emitter = new EventEmitter();
  private events: ExecutionStreamEvent[] = [];
  private timelines = new Map<string, GraphTimeline>();
  private maxEvents = 2000;
  private eventCounter = 0;

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  ingestRuntimeEvent(taskId: string, runtimeEvent: RuntimeEvent): void {
    const mapped = this.mapRuntimeEvent(taskId, runtimeEvent);
    if (mapped) {
      this.pushEvent(mapped);
    }
  }

  ingestGraphStateChange(taskId: string, graphId: string, state: ExecutionGraphState): void {
    const event: ExecutionStreamEvent = {
      id: this.nextId(),
      type: "graph_state_updated",
      timestamp: new Date().toISOString(),
      taskId,
      graphId,
      data: {
        status: state.status,
        nodeCount: state.nodes.length,
        completedCount: state.nodes.filter((n) => n.state === "completed").length,
        failedCount: state.nodes.filter((n) => n.state === "failed").length,
        currentNodeId: state.currentNodeId,
      },
    };
    this.pushEvent(event);

    const timeline = this.timelines.get(graphId);
    if (timeline) {
      timeline.stateSnapshots.push({ timestamp: event.timestamp, state });
      if (state.status === "completed") {
        timeline.status = "completed";
        timeline.completedAt = new Date().toISOString();
      } else if (state.status === "failed") {
        timeline.status = "failed";
        timeline.completedAt = new Date().toISOString();
      }
    }
  }

  ingestIntervention(taskId: string, graphId: string, intervention: Intervention): void {
    const event: ExecutionStreamEvent = {
      id: this.nextId(),
      type: "watcher_intervention",
      timestamp: new Date().toISOString(),
      taskId,
      graphId,
      nodeId: intervention.nodeId || undefined,
      data: {
        interventionId: intervention.id,
        interventionType: intervention.type,
        watcherId: intervention.watcherId,
        reason: intervention.reason,
      },
    };
    this.pushEvent(event);

    const timeline = this.timelines.get(graphId);
    if (timeline) {
      timeline.interventions.push(intervention);
      if (intervention.type === "pause" || intervention.type === "halt") {
        timeline.status = "paused";
      }
    }
  }

  ingestSurvivability(taskId: string, graphId: string, score: SurvivabilityScore): void {
    const event: ExecutionStreamEvent = {
      id: this.nextId(),
      type: "survivability_updated",
      timestamp: new Date().toISOString(),
      taskId,
      graphId,
      data: { ...score },
    };
    this.pushEvent(event);

    const timeline = this.timelines.get(graphId);
    if (timeline) {
      timeline.survivabilityHistory.push({ timestamp: event.timestamp, score });
    }
  }

  startTimeline(graphId: string, taskId: string, objective: string): void {
    this.timelines.set(graphId, {
      graphId,
      taskId,
      objective,
      events: [],
      stateSnapshots: [],
      interventions: [],
      survivabilityHistory: [],
      startedAt: new Date().toISOString(),
      completedAt: null,
      status: "active",
    });
  }

  getTimeline(graphId: string): GraphTimeline | null {
    return this.timelines.get(graphId) || null;
  }

  getActiveTimelines(): GraphTimeline[] {
    return [...this.timelines.values()].filter((t) => t.status === "active" || t.status === "paused");
  }

  getAllTimelines(): GraphTimeline[] {
    return [...this.timelines.values()];
  }

  getEvents(filter?: { taskId?: string; graphId?: string; type?: ExecutionStreamEventType; since?: string }): ExecutionStreamEvent[] {
    let result = this.events;
    if (filter?.taskId) result = result.filter((e) => e.taskId === filter.taskId);
    if (filter?.graphId) result = result.filter((e) => e.graphId === filter.graphId);
    if (filter?.type) result = result.filter((e) => e.type === filter.type);
    if (filter?.since) {
      const sinceTs = new Date(filter.since).getTime();
      result = result.filter((e) => new Date(e.timestamp).getTime() > sinceTs);
    }
    return result;
  }

  getRecentEvents(limit = 50): ExecutionStreamEvent[] {
    return this.events.slice(-limit);
  }

  onEvent(listener: (event: ExecutionStreamEvent) => void): () => void {
    this.emitter.on("stream_event", listener);
    return () => this.emitter.off("stream_event", listener);
  }

  onBatch(listener: (events: ExecutionStreamEvent[]) => void): () => void {
    this.emitter.on("stream_batch", listener);
    return () => this.emitter.off("stream_batch", listener);
  }

  private pushEvent(event: ExecutionStreamEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }

    const timeline = event.graphId ? this.timelines.get(event.graphId) : null;
    if (timeline) {
      timeline.events.push(event);
    }

    this.emitter.emit("stream_event", event);
  }

  private nextId(): string {
    return `es-${Date.now()}-${++this.eventCounter}`;
  }

  private mapRuntimeEvent(taskId: string, re: RuntimeEvent): ExecutionStreamEvent | null {
    const base = { timestamp: new Date().toISOString(), taskId };

    switch (re.type) {
      case "task_started":
        return { ...base, id: this.nextId(), type: "task_lifecycle", data: { action: "started", objective: re.objective, agentId: re.agentId } };
      case "task_done":
        return { ...base, id: this.nextId(), type: "task_lifecycle", data: { action: "completed", confidence: re.result.confidence, iterations: re.result.totalIterations } };
      case "task_failed":
        return { ...base, id: this.nextId(), type: "task_lifecycle", data: { action: "failed", error: re.error, lastIteration: re.lastIteration } };
      case "tool_selected":
        return { ...base, id: this.nextId(), type: "capability_retrieved", data: { toolName: re.toolName, reason: re.reason } };
      case "tool_executing":
        return { ...base, id: this.nextId(), type: "node_executing", data: { toolName: re.toolName } };
      case "tool_executed":
        if (re.success) {
          return { ...base, id: this.nextId(), type: "node_completed", data: { toolName: re.toolName, durationMs: re.durationMs, rowCount: re.rowCount } };
        }
        return { ...base, id: this.nextId(), type: "node_failed", data: { toolName: re.toolName, durationMs: re.durationMs } };
      case "gate_blocked":
        return { ...base, id: this.nextId(), type: "policy_violation", data: { toolName: re.toolName, reason: re.reason } };
      case "gate_escalated":
        return { ...base, id: this.nextId(), type: "approval_requested", data: { toolName: re.toolName, approval: re.approvalRequired } };
      case "reasoning":
        return { ...base, id: this.nextId(), type: "plan_generated", data: { iteration: re.iteration, plan: re.plan.substring(0, 300) } };
      default:
        return null;
    }
  }
}

let instance: ExecutionStream | null = null;

export function getExecutionStream(): ExecutionStream {
  if (!instance) {
    instance = new ExecutionStream();
  }
  return instance;
}
