import type { WatcherDefinition, WatcherEvent, Intervention } from "./watcher-types";
import { getPolicyEngine } from "./policy-engine";

export const deadlockDetector: WatcherDefinition = {
  id: "deadlock-detector",
  name: "Deadlock Detector",
  description: "Detects execution graphs stuck with no progress",
  enabled: true,
  priority: 100,
  events: ["node_post_execute", "node_failed", "node_retry"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    const { graphState } = event;
    const running = graphState.nodes.filter((n) => n.state === "running");
    const pending = graphState.nodes.filter((n) => n.state === "pending");

    if (running.length === 0 && pending.length > 0) {
      const hasUnblockedPending = pending.some((node) => {
        const deps = graphState.edges.filter((e) => e.to === node.id && e.type === "dependency");
        return deps.every((dep) => {
          const src = graphState.nodes.find((n) => n.id === dep.from);
          return src?.state === "completed" || src?.state === "skipped";
        });
      });

      if (!hasUnblockedPending) {
        return {
          id: "",
          type: "halt",
          watcherId: "deadlock-detector",
          graphId: event.graphId,
          nodeId: null,
          reason: "Deadlock detected: no executable nodes remain but graph is not complete",
          appliedAt: "",
          resolvedAt: null,
        };
      }
    }

    return null;
  },
};

export const retryLoopDetector: WatcherDefinition = {
  id: "retry-loop-detector",
  name: "Retry Loop Detector",
  description: "Detects nodes stuck in retry loops",
  enabled: true,
  priority: 95,
  events: ["node_retry"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    if (!event.nodeId) return null;
    const node = event.graphState.nodes.find((n) => n.id === event.nodeId);
    if (!node) return null;

    if (node.retries >= node.maxRetries) {
      return {
        id: "",
        type: "isolate_node",
        watcherId: "retry-loop-detector",
        graphId: event.graphId,
        nodeId: event.nodeId,
        reason: `Node ${node.label} exhausted retries (${node.retries}/${node.maxRetries})`,
        appliedAt: "",
        resolvedAt: null,
      };
    }

    return null;
  },
};

export const budgetWatcher: WatcherDefinition = {
  id: "budget-watcher",
  name: "Budget Watcher",
  description: "Pauses execution when time budget is exceeded",
  enabled: true,
  priority: 90,
  events: ["node_post_execute"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    const { graphState } = event;
    const totalMs = graphState.nodes.reduce((sum, n) => sum + (n.durationMs || 0), 0);

    if (totalMs > 300_000) {
      return {
        id: "",
        type: "pause",
        watcherId: "budget-watcher",
        graphId: event.graphId,
        nodeId: null,
        reason: `Execution budget exceeded: ${Math.round(totalMs / 1000)}s total`,
        appliedAt: "",
        resolvedAt: null,
      };
    }

    return null;
  },
};

export const policyViolationWatcher: WatcherDefinition = {
  id: "policy-violation-watcher",
  name: "Policy Violation Watcher",
  description: "Emits interventions when policy evaluations fail",
  enabled: true,
  priority: 85,
  events: ["node_pre_execute"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    if (!event.nodeId || !event.capability) return null;
    const node = event.graphState.nodes.find((n) => n.id === event.nodeId);
    if (!node) return null;

    const policyEngine = getPolicyEngine();
    const evaluation = policyEngine.evaluate({
      capabilityId: node.capabilityId || "",
      capability: event.capability,
      graphState: event.graphState,
      node,
      executionHistory: [],
    });

    if (evaluation.decision === "reject") {
      return {
        id: "",
        type: "halt",
        watcherId: "policy-violation-watcher",
        graphId: event.graphId,
        nodeId: event.nodeId,
        reason: `Policy violation: ${evaluation.reason}`,
        appliedAt: "",
        resolvedAt: null,
      };
    }

    if (evaluation.decision === "pause" || evaluation.decision === "escalate") {
      return {
        id: "",
        type: "pause",
        watcherId: "policy-violation-watcher",
        graphId: event.graphId,
        nodeId: event.nodeId,
        reason: `Policy escalation: ${evaluation.reason}`,
        appliedAt: "",
        resolvedAt: null,
        metadata: { escalationRequired: evaluation.escalationRequired },
      };
    }

    return null;
  },
};

export const cascadeFailureWatcher: WatcherDefinition = {
  id: "cascade-failure-watcher",
  name: "Cascade Failure Watcher",
  description: "Triggers replan when multiple nodes fail in sequence",
  enabled: true,
  priority: 80,
  events: ["node_failed"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    const { graphState } = event;
    const failedNodes = graphState.nodes.filter((n) => n.state === "failed");

    if (failedNodes.length >= 3) {
      return {
        id: "",
        type: "trigger_replan",
        watcherId: "cascade-failure-watcher",
        graphId: event.graphId,
        nodeId: null,
        reason: `Cascade failure: ${failedNodes.length} nodes failed — triggering replan`,
        appliedAt: "",
        resolvedAt: null,
      };
    }

    return null;
  },
};

export const slowExecutionWatcher: WatcherDefinition = {
  id: "slow-execution-watcher",
  name: "Slow Execution Watcher",
  description: "Warns when individual nodes take too long",
  enabled: true,
  priority: 70,
  events: ["node_post_execute"],
  handler: async (event: WatcherEvent): Promise<Intervention | null> => {
    if (!event.nodeId) return null;
    const node = event.graphState.nodes.find((n) => n.id === event.nodeId);
    if (!node || !node.durationMs) return null;

    const estimated = (node.metadata.estimatedMs as number) || 30_000;
    if (node.durationMs > estimated * 3) {
      return {
        id: "",
        type: "downgrade",
        watcherId: "slow-execution-watcher",
        graphId: event.graphId,
        nodeId: event.nodeId,
        reason: `Slow execution: ${node.label} took ${Math.round(node.durationMs / 1000)}s (estimated ${Math.round(estimated / 1000)}s)`,
        appliedAt: "",
        resolvedAt: null,
      };
    }

    return null;
  },
};

export function getDefaultWatchers(): WatcherDefinition[] {
  return [
    deadlockDetector,
    retryLoopDetector,
    budgetWatcher,
    policyViolationWatcher,
    cascadeFailureWatcher,
    slowExecutionWatcher,
  ];
}
