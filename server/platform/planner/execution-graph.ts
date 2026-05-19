import { v4 as uuidv4 } from "uuid";
import type {
  ExecutionGraphState,
  GraphNode,
  GraphEdge,
  GraphNodeState,
  EdgeType,
  PlanStep,
  ExecutionPlan,
} from "./planner-types";

export class ExecutionGraph {
  private state: ExecutionGraphState;

  constructor(taskId: string, objective: string) {
    this.state = {
      id: uuidv4(),
      taskId,
      objective,
      nodes: [],
      edges: [],
      currentNodeId: null,
      status: "planning",
      replanCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
      totalDurationMs: null,
    };
  }

  static fromState(state: ExecutionGraphState): ExecutionGraph {
    const graph = new ExecutionGraph(state.taskId, state.objective);
    graph.state = { ...state };
    return graph;
  }

  getId(): string {
    return this.state.id;
  }

  getState(): ExecutionGraphState {
    return { ...this.state, updatedAt: new Date().toISOString() };
  }

  buildFromPlan(plan: ExecutionPlan): void {
    this.state.nodes = [];
    this.state.edges = [];

    const stepNodeMap = new Map<string, string>();

    for (const step of plan.steps) {
      const nodeId = uuidv4();
      stepNodeMap.set(step.capabilityId, nodeId);

      const node: GraphNode = {
        id: nodeId,
        type: this.inferNodeType(step),
        capabilityId: step.capabilityId,
        label: step.capabilityName,
        description: step.reason,
        state: "pending",
        retries: 0,
        maxRetries: step.riskLevel === "high" ? 1 : 2,
        startedAt: null,
        completedAt: null,
        durationMs: null,
        error: null,
        metadata: {
          reliability: step.reliability,
          estimatedMs: step.estimatedMs,
          riskLevel: step.riskLevel,
        },
      };

      this.state.nodes.push(node);

      if (step.fallbackCapabilityId) {
        const fallbackNodeId = uuidv4();
        const fallbackNode: GraphNode = {
          id: fallbackNodeId,
          type: "retry",
          capabilityId: step.fallbackCapabilityId,
          label: `Fallback: ${step.capabilityName}`,
          description: `Fallback if ${step.capabilityName} fails`,
          state: "pending",
          retries: 0,
          maxRetries: 1,
          startedAt: null,
          completedAt: null,
          durationMs: null,
          error: null,
          metadata: { fallbackOf: nodeId },
        };
        this.state.nodes.push(fallbackNode);

        this.state.edges.push({
          id: uuidv4(),
          from: nodeId,
          to: fallbackNodeId,
          type: "fallback",
          label: "on failure",
        });
      }
    }

    for (const step of plan.steps) {
      const toNodeId = stepNodeMap.get(step.capabilityId);
      if (!toNodeId) continue;

      for (const depId of step.dependsOn) {
        const fromNodeId = stepNodeMap.get(depId);
        if (fromNodeId) {
          this.state.edges.push({
            id: uuidv4(),
            from: fromNodeId,
            to: toNodeId,
            type: "dependency",
          });
        }
      }
    }

    this.state.status = "executing";
    this.state.updatedAt = new Date().toISOString();
  }

  getNextExecutableNodes(): GraphNode[] {
    return this.state.nodes.filter((node) => {
      if (node.state !== "pending") return false;
      const incomingDeps = this.state.edges.filter(
        (e) => e.to === node.id && e.type === "dependency"
      );
      return incomingDeps.every((dep) => {
        const sourceNode = this.state.nodes.find((n) => n.id === dep.from);
        return sourceNode?.state === "completed" || sourceNode?.state === "skipped";
      });
    });
  }

  markNodeRunning(nodeId: string): void {
    const node = this.findNode(nodeId);
    if (node) {
      node.state = "running";
      node.startedAt = new Date().toISOString();
      this.state.currentNodeId = nodeId;
      this.state.updatedAt = new Date().toISOString();
    }
  }

  markNodeCompleted(nodeId: string, output: unknown, durationMs: number): void {
    const node = this.findNode(nodeId);
    if (node) {
      node.state = "completed";
      node.output = output;
      node.completedAt = new Date().toISOString();
      node.durationMs = durationMs;
      this.state.updatedAt = new Date().toISOString();

      if (this.state.currentNodeId === nodeId) {
        this.state.currentNodeId = null;
      }
    }
  }

  markNodeFailed(nodeId: string, error: string, durationMs: number): void {
    const node = this.findNode(nodeId);
    if (node) {
      node.error = error;
      node.durationMs = durationMs;

      if (node.retries < node.maxRetries) {
        node.retries++;
        node.state = "retrying";
      } else {
        node.state = "failed";
        node.completedAt = new Date().toISOString();
        this.activateFallback(nodeId);
      }

      this.state.updatedAt = new Date().toISOString();
      if (this.state.currentNodeId === nodeId) {
        this.state.currentNodeId = null;
      }
    }
  }

  markNodeSkipped(nodeId: string): void {
    const node = this.findNode(nodeId);
    if (node) {
      node.state = "skipped";
      node.completedAt = new Date().toISOString();
      this.state.updatedAt = new Date().toISOString();
    }
  }

  markGraphCompleted(): void {
    this.state.status = "completed";
    this.state.completedAt = new Date().toISOString();
    this.state.totalDurationMs = this.computeTotalDuration();
    this.state.updatedAt = new Date().toISOString();
  }

  markGraphFailed(): void {
    this.state.status = "failed";
    this.state.completedAt = new Date().toISOString();
    this.state.totalDurationMs = this.computeTotalDuration();
    this.state.updatedAt = new Date().toISOString();
  }

  markReplanning(): void {
    this.state.status = "replanning";
    this.state.replanCount++;
    this.state.updatedAt = new Date().toISOString();
  }

  isComplete(): boolean {
    const activeNodes = this.state.nodes.filter(
      (n) => n.state !== "completed" && n.state !== "skipped" && n.state !== "failed"
    );
    return activeNodes.length === 0;
  }

  hasCriticalFailure(): boolean {
    const failedNodes = this.state.nodes.filter((n) => n.state === "failed");
    for (const failed of failedNodes) {
      const hasFallback = this.state.edges.some(
        (e) => e.from === failed.id && e.type === "fallback"
      );
      if (!hasFallback) {
        const hasCompletedFallback = this.state.nodes.some(
          (n) => n.metadata.fallbackOf === failed.id && n.state === "completed"
        );
        if (!hasCompletedFallback) return true;
      }
    }
    return false;
  }

  getCompletedOutputs(): Array<{ nodeId: string; label: string; output: unknown }> {
    return this.state.nodes
      .filter((n) => n.state === "completed" && n.output != null)
      .map((n) => ({ nodeId: n.id, label: n.label, output: n.output }));
  }

  getProgress(): { total: number; completed: number; failed: number; pending: number } {
    const nodes = this.state.nodes.filter((n) => n.type !== "retry");
    return {
      total: nodes.length,
      completed: nodes.filter((n) => n.state === "completed").length,
      failed: nodes.filter((n) => n.state === "failed").length,
      pending: nodes.filter((n) => n.state === "pending" || n.state === "running").length,
    };
  }

  getReplanCount(): number {
    return this.state.replanCount;
  }

  private activateFallback(failedNodeId: string): void {
    const fallbackEdge = this.state.edges.find(
      (e) => e.from === failedNodeId && e.type === "fallback"
    );
    if (fallbackEdge) {
      const fallbackNode = this.findNode(fallbackEdge.to);
      if (fallbackNode && fallbackNode.state === "pending") {
        // Fallback is now eligible for execution (no dependency change needed)
      }
    }
  }

  private findNode(id: string): GraphNode | undefined {
    return this.state.nodes.find((n) => n.id === id);
  }

  private inferNodeType(step: PlanStep): GraphNode["type"] {
    if (step.capabilityId.startsWith("agent:")) return "agent";
    if (step.capabilityId.startsWith("workflow:")) return "workflow";
    if (step.capabilityId.startsWith("mcp:")) return "capability";
    if (step.capabilityId.startsWith("tool:")) return "tool";
    return "capability";
  }

  private computeTotalDuration(): number {
    return this.state.nodes.reduce((sum, n) => sum + (n.durationMs || 0), 0);
  }
}
