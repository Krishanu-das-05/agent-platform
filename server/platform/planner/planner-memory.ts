import type { ExecutionGraphState, PlannerTelemetryRecord } from "./planner-types";

type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

export class PlannerMemory {
  private queryFn: QueryFn | null = null;
  private telemetryBuffer: PlannerTelemetryRecord[] = [];

  setQueryFn(fn: QueryFn): void {
    this.queryFn = fn;
  }

  async persistGraph(state: ExecutionGraphState): Promise<void> {
    if (!this.queryFn) return;
    try {
      await this.queryFn(
        `INSERT INTO execution_graphs (id, task_id, objective, state, status, replan_count, created_at, updated_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           state = $4, status = $5, replan_count = $6, updated_at = $8, completed_at = $9`,
        [
          state.id,
          state.taskId,
          state.objective,
          JSON.stringify({ nodes: state.nodes, edges: state.edges, currentNodeId: state.currentNodeId }),
          state.status,
          state.replanCount,
          state.createdAt,
          state.updatedAt,
          state.completedAt,
        ]
      );
    } catch {}
  }

  async loadGraph(graphId: string): Promise<ExecutionGraphState | null> {
    if (!this.queryFn) return null;
    try {
      const result = await this.queryFn<{
        id: string; task_id: string; objective: string; state: any;
        status: string; replan_count: number; created_at: string;
        updated_at: string; completed_at: string | null;
      }>(
        `SELECT * FROM execution_graphs WHERE id = $1`,
        [graphId]
      );
      if (result.rows.length === 0) return null;
      const row = result.rows[0];
      const graphState = typeof row.state === "string" ? JSON.parse(row.state) : row.state;

      return {
        id: row.id,
        taskId: row.task_id,
        objective: row.objective,
        nodes: graphState.nodes || [],
        edges: graphState.edges || [],
        currentNodeId: graphState.currentNodeId || null,
        status: row.status as any,
        replanCount: row.replan_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at,
        totalDurationMs: null,
      };
    } catch {
      return null;
    }
  }

  async loadGraphByTaskId(taskId: string): Promise<ExecutionGraphState | null> {
    if (!this.queryFn) return null;
    try {
      const result = await this.queryFn<{
        id: string; task_id: string; objective: string; state: any;
        status: string; replan_count: number; created_at: string;
        updated_at: string; completed_at: string | null;
      }>(
        `SELECT * FROM execution_graphs WHERE task_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [taskId]
      );
      if (result.rows.length === 0) return null;
      const row = result.rows[0];
      const graphState = typeof row.state === "string" ? JSON.parse(row.state) : row.state;

      return {
        id: row.id,
        taskId: row.task_id,
        objective: row.objective,
        nodes: graphState.nodes || [],
        edges: graphState.edges || [],
        currentNodeId: graphState.currentNodeId || null,
        status: row.status as any,
        replanCount: row.replan_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at,
        totalDurationMs: null,
      };
    } catch {
      return null;
    }
  }

  recordTelemetry(record: PlannerTelemetryRecord): void {
    this.telemetryBuffer.push(record);
    if (this.telemetryBuffer.length >= 10) {
      this.flushTelemetry().catch(() => {});
    }
  }

  async flushTelemetry(): Promise<void> {
    if (!this.queryFn || this.telemetryBuffer.length === 0) return;
    const batch = this.telemetryBuffer.splice(0);
    for (const rec of batch) {
      try {
        await this.queryFn(
          `INSERT INTO planner_telemetry (id, task_id, objective, status, total_steps, completed_steps, failed_steps, replan_count, total_duration_ms, capability_chain, fallbacks_used, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            rec.planId, rec.taskId, rec.objective, rec.status,
            rec.totalSteps, rec.completedSteps, rec.failedSteps,
            rec.replanCount, rec.totalDurationMs,
            JSON.stringify(rec.capabilityChain), rec.fallbacksUsed, rec.createdAt,
          ]
        );
      } catch {}
    }
  }

  async getReliableChains(limit: number = 10): Promise<string[][]> {
    if (!this.queryFn) return [];
    try {
      const result = await this.queryFn<{ capability_chain: string }>(
        `SELECT capability_chain FROM planner_telemetry
         WHERE status = 'completed' AND failed_steps = 0
         ORDER BY total_duration_ms ASC
         LIMIT $1`,
        [limit]
      );
      return result.rows.map((r) => {
        const chain = typeof r.capability_chain === "string"
          ? JSON.parse(r.capability_chain)
          : r.capability_chain;
        return Array.isArray(chain) ? chain : [];
      });
    } catch {
      return [];
    }
  }

  async getPlannerStats(): Promise<{
    totalPlans: number;
    successRate: number;
    avgDurationMs: number;
    replanRate: number;
    fallbackRate: number;
  }> {
    if (!this.queryFn) {
      return { totalPlans: 0, successRate: 0, avgDurationMs: 0, replanRate: 0, fallbackRate: 0 };
    }
    try {
      const result = await this.queryFn<{
        total: number; completed: number; avg_duration: number;
        replanned: number; with_fallbacks: number;
      }>(
        `SELECT
           COUNT(*)::int as total,
           COUNT(*) FILTER (WHERE status = 'completed')::int as completed,
           COALESCE(AVG(total_duration_ms), 0)::int as avg_duration,
           COUNT(*) FILTER (WHERE replan_count > 0)::int as replanned,
           COUNT(*) FILTER (WHERE fallbacks_used > 0)::int as with_fallbacks
         FROM planner_telemetry`
      );
      const row = result.rows[0] || { total: 0, completed: 0, avg_duration: 0, replanned: 0, with_fallbacks: 0 };
      return {
        totalPlans: row.total,
        successRate: row.total > 0 ? row.completed / row.total : 0,
        avgDurationMs: row.avg_duration,
        replanRate: row.total > 0 ? row.replanned / row.total : 0,
        fallbackRate: row.total > 0 ? row.with_fallbacks / row.total : 0,
      };
    } catch {
      return { totalPlans: 0, successRate: 0, avgDurationMs: 0, replanRate: 0, fallbackRate: 0 };
    }
  }
}

let instance: PlannerMemory | null = null;

export function getPlannerMemory(): PlannerMemory {
  if (!instance) {
    instance = new PlannerMemory();
  }
  return instance;
}
