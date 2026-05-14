// Re-exports from platform layer
export { AgentRuntime } from "../platform/runtime/runtime";
export type { RuntimeConfig, GovernanceGateInterface, LLMInterface, StatePersister } from "../platform/runtime/runtime";

// DB-backed state persister for the FactoryMind deployment
import { query } from "../db/connection";
import type { RuntimeState } from "../platform/types/runtime-types";
import type { Scratchpad } from "../platform/runtime/scratchpad";
import type { StatePersister } from "../platform/runtime/runtime";

export class DbStatePersister implements StatePersister {
  async persist(state: RuntimeState, scratchpad: Scratchpad): Promise<void> {
    try {
      await query(
        `INSERT INTO runtime_tasks (id, thread_id, user_id, agent_id, task_type, status, priority, objective, state, iteration, confidence, max_iterations, started_at, last_activity_at, parent_task_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           status = $6, state = $9, iteration = $10, confidence = $11,
           last_activity_at = $14, result = runtime_tasks.result`,
        [
          state.taskId,
          state.threadId,
          state.userId,
          state.agentId,
          state.taskType,
          state.status,
          1000000,
          state.objective,
          JSON.stringify({ scratchpad: scratchpad.serialize() }),
          state.iteration,
          state.confidence,
          state.maxIterations,
          state.startedAt,
          state.lastActivityAt,
          state.parentTaskId || null,
        ]
      );
    } catch (err) {
      console.warn("[agent-runtime] Failed to persist state:", err instanceof Error ? err.message : err);
    }
  }
}

export function createDbStatePersister(): DbStatePersister {
  return new DbStatePersister();
}
