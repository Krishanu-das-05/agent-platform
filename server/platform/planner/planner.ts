import type {
  ExecutionPlan,
  ReplanTrigger,
  PlannerTelemetryRecord,
  GraphNode,
} from "./planner-types";
import type { CapabilityExecutionResult } from "../capabilities/capability-types";
import { ExecutionGraph } from "./execution-graph";
import { buildExecutionStrategy } from "./execution-strategy";
import { getPlannerMemory } from "./planner-memory";
import { searchCapabilities } from "../capabilities/capability-search";
import { getCapabilityRegistry } from "../capabilities/capability-registry";
import { v4 as uuidv4 } from "uuid";

const MAX_REPLANS = 3;
const MAX_PLAN_STEPS = 6;

export interface PlannerConfig {
  taskId: string;
  objective: string;
  taskType: string;
  agentId: string;
  maxSteps?: number;
}

export interface PlannerExecutionResult {
  success: boolean;
  outputs: Array<{ nodeId: string; label: string; output: unknown }>;
  graph: ExecutionGraph;
  totalDurationMs: number;
  replanCount: number;
}

export class AdaptivePlanner {
  private config: PlannerConfig;
  private graph: ExecutionGraph;
  private plan: ExecutionPlan | null = null;
  private startMs: number = 0;

  constructor(config: PlannerConfig) {
    this.config = config;
    this.graph = new ExecutionGraph(config.taskId, config.objective);
  }

  async generatePlan(): Promise<ExecutionPlan> {
    const maxSteps = this.config.maxSteps || MAX_PLAN_STEPS;
    const capabilities = await searchCapabilities(this.config.objective, {
      limit: maxSteps * 2,
    });

    this.plan = buildExecutionStrategy({
      objective: this.config.objective,
      capabilities,
      taskType: this.config.taskType,
      maxSteps,
    });

    this.graph.buildFromPlan(this.plan);

    const memory = getPlannerMemory();
    await memory.persistGraph(this.graph.getState());

    return this.plan;
  }

  async execute(): Promise<PlannerExecutionResult> {
    this.startMs = Date.now();

    if (!this.plan) {
      await this.generatePlan();
    }

    const registry = getCapabilityRegistry();
    const memory = getPlannerMemory();

    while (!this.graph.isComplete()) {
      const nextNodes = this.graph.getNextExecutableNodes();

      if (nextNodes.length === 0) {
        if (this.graph.hasCriticalFailure()) {
          const canReplan = this.graph.getReplanCount() < MAX_REPLANS;
          if (canReplan) {
            const failedNode = this.getFirstFailedNode();
            if (failedNode) {
              await this.replan({
                reason: "execution_failed",
                failedNodeId: failedNode.id,
                details: failedNode.error || "Unknown failure",
              });
              continue;
            }
          }
          this.graph.markGraphFailed();
          break;
        }
        this.graph.markGraphCompleted();
        break;
      }

      // Execute nodes in parallel when possible
      const execPromises = nextNodes.map((node) => this.executeNode(node, registry));
      await Promise.allSettled(execPromises);

      await memory.persistGraph(this.graph.getState());
    }

    if (this.graph.isComplete() && !this.graph.hasCriticalFailure()) {
      this.graph.markGraphCompleted();
    }

    const totalDurationMs = Date.now() - this.startMs;

    this.recordTelemetry(totalDurationMs);
    await memory.persistGraph(this.graph.getState());

    return {
      success: this.graph.getState().status === "completed",
      outputs: this.graph.getCompletedOutputs(),
      graph: this.graph,
      totalDurationMs,
      replanCount: this.graph.getReplanCount(),
    };
  }

  getGraph(): ExecutionGraph {
    return this.graph;
  }

  getPlan(): ExecutionPlan | null {
    return this.plan;
  }

  async replan(trigger: ReplanTrigger): Promise<void> {
    this.graph.markReplanning();

    const failedCapabilities = this.graph.getState().nodes
      .filter((n) => n.state === "failed")
      .map((n) => n.capabilityId)
      .filter(Boolean) as string[];

    const capabilities = await searchCapabilities(this.config.objective, {
      limit: MAX_PLAN_STEPS * 2,
    });

    const filteredCaps = capabilities.filter(
      (c) => !failedCapabilities.includes(c.capability.id)
    );

    const pendingNodes = this.graph.getState().nodes.filter(
      (n) => n.state === "pending" || n.state === "retrying"
    );
    for (const node of pendingNodes) {
      this.graph.markNodeSkipped(node.id);
    }

    const newPlan = buildExecutionStrategy({
      objective: this.config.objective,
      capabilities: filteredCaps,
      taskType: this.config.taskType,
      maxSteps: Math.max(2, MAX_PLAN_STEPS - this.graph.getReplanCount()),
    });

    // Append new plan nodes to existing graph
    for (const step of newPlan.steps) {
      const nodeId = uuidv4();
      this.graph.getState().nodes.push({
        id: nodeId,
        type: step.capabilityId.startsWith("agent:") ? "agent"
          : step.capabilityId.startsWith("workflow:") ? "workflow"
          : step.capabilityId.startsWith("tool:") ? "tool"
          : "capability",
        capabilityId: step.capabilityId,
        label: `[replan] ${step.capabilityName}`,
        description: step.reason,
        state: "pending",
        retries: 0,
        maxRetries: 1,
        startedAt: null,
        completedAt: null,
        durationMs: null,
        error: null,
        metadata: {
          reliability: step.reliability,
          estimatedMs: step.estimatedMs,
          riskLevel: step.riskLevel,
        },
      });
    }

    this.graph.getState().status = "executing";
    this.plan = newPlan;

    const memory = getPlannerMemory();
    await memory.persistGraph(this.graph.getState());
  }

  private async executeNode(
    node: GraphNode,
    registry: ReturnType<typeof getCapabilityRegistry>
  ): Promise<void> {
    if (!node.capabilityId) {
      this.graph.markNodeSkipped(node.id);
      return;
    }

    this.graph.markNodeRunning(node.id);
    const start = Date.now();

    try {
      const result = await registry.execute(node.capabilityId, node.input || {});
      const durationMs = Date.now() - start;

      if (result.success) {
        this.graph.markNodeCompleted(node.id, result.data, durationMs);
      } else {
        this.graph.markNodeFailed(node.id, result.error || "Execution failed", durationMs);
      }
    } catch (err) {
      const durationMs = Date.now() - start;
      const error = err instanceof Error ? err.message : String(err);
      this.graph.markNodeFailed(node.id, error, durationMs);
    }
  }

  private getFirstFailedNode(): GraphNode | null {
    return this.graph.getState().nodes.find((n) => n.state === "failed") || null;
  }

  private recordTelemetry(totalDurationMs: number): void {
    const state = this.graph.getState();
    const progress = this.graph.getProgress();
    const capabilityChain = state.nodes
      .filter((n) => n.state === "completed" && n.capabilityId)
      .map((n) => n.capabilityId!);
    const fallbacksUsed = state.nodes
      .filter((n) => n.metadata.fallbackOf && n.state === "completed")
      .length;

    const record: PlannerTelemetryRecord = {
      planId: state.id,
      taskId: state.taskId,
      objective: state.objective,
      status: state.status === "completed" ? "completed" : state.replanCount > 0 ? "replanned" : "failed",
      totalSteps: progress.total,
      completedSteps: progress.completed,
      failedSteps: progress.failed,
      replanCount: state.replanCount,
      totalDurationMs,
      capabilityChain,
      fallbacksUsed,
      createdAt: new Date().toISOString(),
    };

    getPlannerMemory().recordTelemetry(record);
  }
}

export function createPlanner(config: PlannerConfig): AdaptivePlanner {
  return new AdaptivePlanner(config);
}
