import { v4 as uuidv4 } from "uuid";
import { CronExpressionParser } from "cron-parser";
import { broadcastToMissionControl } from "../runtime/event-emitter";
import { getNotifier } from "../notifications/notifier";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TriggerCondition {
  type: "metric_threshold" | "schedule";
  metricQuery?: string;
  operator?: "lt" | "gt" | "eq";
  thresholdValue?: number;
  cron?: string;
}

export interface TriggerAction {
  type: "run_investigation" | "generate_report" | "send_notification";
  objective: string;
  agentId?: string;
  workflowId?: string;
}

export interface TriggerDefinitionRow {
  id: string;
  name: string;
  is_active: boolean;
  condition: TriggerCondition;
  action: TriggerAction;
  cooldown_minutes: number;
  last_fired_at: string | null;
  notify_personas?: string[];
  description?: string;
}

export interface TriggerFireLogEntry {
  id: string;
  trigger_id: string;
  trigger_name: string;
  fired_at: string;
  metric_value: number | null;
  task_id: string | null;
  status: string;
}

export interface NerveStatus {
  active: boolean;
  triggerCount: number;
  lastThresholdEvalAt: Date | null;
  lastScheduleEvalAt: Date | null;
  recentFires: TriggerFireLogEntry[];
}

export type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

export type WorkflowRunner = (params: {
  triggerId: string;
  triggerName: string;
  metricValue: number | null;
  conditionMet: boolean;
  objective: string;
  agentId?: string;
}) => Promise<void>;

// ---------------------------------------------------------------------------
// NerveTriggerEngine
// ---------------------------------------------------------------------------

const THRESHOLD_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const SCHEDULE_INTERVAL_MS = 60 * 1000; // 1 minute

export class NerveTriggerEngine {
  private queryFn: QueryFn;
  private workflowRunner: WorkflowRunner;
  private thresholdTimer: ReturnType<typeof setInterval> | null = null;
  private scheduleTimer: ReturnType<typeof setInterval> | null = null;
  private lastThresholdEvalAt: Date | null = null;
  private lastScheduleEvalAt: Date | null = null;
  private engineStartedAt: Date | null = null;
  private _active = false;

  constructor(queryFn: QueryFn, workflowRunner: WorkflowRunner) {
    this.queryFn = queryFn;
    this.workflowRunner = workflowRunner;
  }

  start(): void {
    if (this._active) return;
    this._active = true;
    this.engineStartedAt = new Date();

    this.thresholdTimer = setInterval(() => {
      this.evaluateThresholdTriggers().catch((err) => {
        console.error("[nerve] Threshold evaluation cycle failed:", err instanceof Error ? err.message : err);
      });
    }, THRESHOLD_INTERVAL_MS);

    this.scheduleTimer = setInterval(() => {
      this.evaluateScheduleTriggers().catch((err) => {
        console.error("[nerve] Schedule evaluation cycle failed:", err instanceof Error ? err.message : err);
      });
    }, SCHEDULE_INTERVAL_MS);

    // Run initial evaluation after short delay to let system stabilize
    setTimeout(() => {
      this.evaluateThresholdTriggers().catch(() => {});
      this.evaluateScheduleTriggers().catch(() => {});
    }, 5000);

    console.log("[nerve] Trigger engine started");
  }

  stop(): void {
    if (this.thresholdTimer) {
      clearInterval(this.thresholdTimer);
      this.thresholdTimer = null;
    }
    if (this.scheduleTimer) {
      clearInterval(this.scheduleTimer);
      this.scheduleTimer = null;
    }
    this._active = false;
    console.log("[nerve] Trigger engine stopped");
  }

  async getStatus(): Promise<NerveStatus> {
    let triggerCount = 0;
    let recentFires: TriggerFireLogEntry[] = [];

    try {
      const countResult = await this.queryFn<{ cnt: number }>(
        `SELECT count(*)::int as cnt FROM trigger_definitions WHERE is_active = true`
      );
      triggerCount = countResult.rows[0]?.cnt || 0;
    } catch {}

    try {
      const firesResult = await this.queryFn<TriggerFireLogEntry>(
        `SELECT id, trigger_id, trigger_name, fired_at, metric_value, task_id, status
         FROM trigger_fire_log ORDER BY fired_at DESC LIMIT 10`
      );
      recentFires = firesResult.rows;
    } catch {}

    return {
      active: this._active,
      triggerCount,
      lastThresholdEvalAt: this.lastThresholdEvalAt,
      lastScheduleEvalAt: this.lastScheduleEvalAt,
      recentFires,
    };
  }

  // -------------------------------------------------------------------------
  // Threshold Evaluation
  // -------------------------------------------------------------------------

  async evaluateThresholdTriggers(): Promise<void> {
    this.lastThresholdEvalAt = new Date();

    let triggers: TriggerDefinitionRow[];
    try {
      const result = await this.queryFn<TriggerDefinitionRow>(
        `SELECT id, name, is_active, condition, action, cooldown_minutes, last_fired_at
         FROM trigger_definitions
         WHERE is_active = true AND condition->>'type' = 'metric_threshold'`
      );
      triggers = result.rows;
    } catch (err) {
      console.warn("[nerve] Failed to load threshold triggers:", err instanceof Error ? err.message : err);
      return;
    }

    for (const trigger of triggers) {
      try {
        await this.evaluateSingleThresholdTrigger(trigger);
      } catch (err) {
        console.warn(`[nerve] Error evaluating trigger "${trigger.name}":`, err instanceof Error ? err.message : err);
      }
    }
  }

  private async evaluateSingleThresholdTrigger(trigger: TriggerDefinitionRow): Promise<void> {
    const condition = typeof trigger.condition === "string"
      ? JSON.parse(trigger.condition) as TriggerCondition
      : trigger.condition;

    if (!condition.metricQuery || !condition.operator || condition.thresholdValue === undefined) {
      return;
    }

    // Run the metric query with timeout
    let metricValue: number;
    try {
      const timeoutMs = 10_000;
      const result = await Promise.race([
        this.queryFn<{ value: number }>(condition.metricQuery),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Query timeout (10s)")), timeoutMs)
        ),
      ]);
      if (result.rows.length === 0) return;
      metricValue = Number(result.rows[0].value);
      if (isNaN(metricValue)) return;
    } catch (err) {
      console.warn(`[nerve] Metric query failed for trigger "${trigger.name}":`, err instanceof Error ? err.message : err);
      this.emitEvaluated(trigger, null, false);
      return;
    }

    // Evaluate condition
    const conditionMet = this.evaluateCondition(metricValue, condition.operator, condition.thresholdValue);
    this.emitEvaluated(trigger, metricValue, conditionMet);

    if (!conditionMet) return;

    // Check cooldown
    if (!this.cooldownElapsed(trigger.last_fired_at, trigger.cooldown_minutes)) {
      return;
    }

    // Fire the trigger
    await this.fireTrigger(trigger, metricValue);
  }

  private evaluateCondition(value: number, operator: string, threshold: number): boolean {
    return evaluateThreshold(value, operator, threshold);
  }

  // -------------------------------------------------------------------------
  // Schedule Evaluation
  // -------------------------------------------------------------------------

  async evaluateScheduleTriggers(): Promise<void> {
    this.lastScheduleEvalAt = new Date();

    let triggers: TriggerDefinitionRow[];
    try {
      const result = await this.queryFn<TriggerDefinitionRow>(
        `SELECT id, name, is_active, condition, action, cooldown_minutes, last_fired_at
         FROM trigger_definitions
         WHERE is_active = true AND condition->>'type' = 'schedule'`
      );
      triggers = result.rows;
    } catch (err) {
      console.warn("[nerve] Failed to load schedule triggers:", err instanceof Error ? err.message : err);
      return;
    }

    for (const trigger of triggers) {
      try {
        await this.evaluateSingleScheduleTrigger(trigger);
      } catch (err) {
        console.warn(`[nerve] Error evaluating schedule trigger "${trigger.name}":`, err instanceof Error ? err.message : err);
      }
    }
  }

  private async evaluateSingleScheduleTrigger(trigger: TriggerDefinitionRow): Promise<void> {
    const condition = typeof trigger.condition === "string"
      ? JSON.parse(trigger.condition) as TriggerCondition
      : trigger.condition;

    if (!condition.cron) return;

    const sinceDate = trigger.last_fired_at
      ? new Date(trigger.last_fired_at)
      : (this.engineStartedAt || new Date(Date.now() - SCHEDULE_INTERVAL_MS));

    const shouldFire = this.cronShouldHaveFired(condition.cron, sinceDate);
    this.emitEvaluated(trigger, null, shouldFire);

    if (!shouldFire) return;

    // Check cooldown
    if (!this.cooldownElapsed(trigger.last_fired_at, trigger.cooldown_minutes)) {
      return;
    }

    await this.fireTrigger(trigger, null);
  }

  cronShouldHaveFired(cronExpr: string, since: Date): boolean {
    try {
      const interval = CronExpressionParser.parse(cronExpr, {
        currentDate: since,
      });
      const nextFire = interval.next().toDate();
      return nextFire.getTime() <= Date.now();
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Shared Fire Logic
  // -------------------------------------------------------------------------

  private cooldownElapsed(lastFiredAt: string | null, cooldownMinutes: number): boolean {
    if (!lastFiredAt) return true;
    const elapsed = Date.now() - new Date(lastFiredAt).getTime();
    return elapsed >= cooldownMinutes * 60 * 1000;
  }

  private async fireTrigger(trigger: TriggerDefinitionRow, metricValue: number | null): Promise<void> {
    const action = typeof trigger.action === "string"
      ? JSON.parse(trigger.action) as TriggerAction
      : trigger.action;

    const fireLogId = uuidv4();

    // Insert fire log entry with 'firing' status
    try {
      await this.queryFn(
        `INSERT INTO trigger_fire_log (id, trigger_id, trigger_name, fired_at, metric_value, status)
         VALUES ($1, $2, $3, NOW(), $4, 'firing')`,
        [fireLogId, trigger.id, trigger.name, metricValue]
      );
    } catch (err) {
      console.warn(`[nerve] Failed to insert fire log for "${trigger.name}":`, err instanceof Error ? err.message : err);
      return;
    }

    // Emit fire event
    broadcastToMissionControl({
      type: "task_started",
      taskId: fireLogId,
      objective: `[nerve] Trigger fired: ${trigger.name}`,
      agentId: action.agentId || "orchestrator",
    });

    const notifyPersonas = Array.isArray(trigger.notify_personas)
      ? trigger.notify_personas
      : [];

    void getNotifier().notify({
      type: "trigger_fired",
      title: trigger.name,
      body: metricValue != null
        ? `${trigger.name}: metric is ${metricValue} (threshold: ${condition.operator} ${condition.thresholdValue})`
        : `${trigger.name}: condition met`,
      severity: "warning",
      triggerId: trigger.id,
      metadata: {
        metricValue,
        conditionMet: true,
        notifyPersonas: notifyPersonas,
        investigationObjective: action.objective,
        actionType: "start_investigation",
        actionLabel: "Investigate Now",
        threshold: condition.thresholdValue,
        operator: condition.operator,
      },
    });

    // Execute the workflow action
    try {
      await this.workflowRunner({
        triggerId: trigger.id,
        triggerName: trigger.name,
        metricValue,
        conditionMet: true,
        objective: action.objective,
        agentId: action.agentId,
      });

      // Update fire log to completed
      await this.queryFn(
        `UPDATE trigger_fire_log SET status = 'completed' WHERE id = $1`,
        [fireLogId]
      );
    } catch (err) {
      // Update fire log to failed
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      await this.queryFn(
        `UPDATE trigger_fire_log SET status = 'failed' WHERE id = $1`,
        [fireLogId]
      ).catch(() => {});
      console.warn(`[nerve] Workflow execution failed for trigger "${trigger.name}": ${errorMsg}`);
    }

    // Update last_fired_at on the trigger definition
    try {
      await this.queryFn(
        `UPDATE trigger_definitions SET last_fired_at = NOW() WHERE id = $1`,
        [trigger.id]
      );
    } catch {}
  }

  private emitEvaluated(trigger: TriggerDefinitionRow, metricValue: number | null, conditionMet: boolean): void {
    broadcastToMissionControl({
      type: "tool_executed",
      toolName: `nerve:evaluate:${trigger.name}`,
      rowCount: conditionMet ? 1 : 0,
      durationMs: 0,
      success: true,
    });
  }
}

export function evaluateThreshold(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case "lt": return value < threshold;
    case "gt": return value > threshold;
    case "eq": return value === threshold;
    case "lte": return value <= threshold;
    case "gte": return value >= threshold;
    default: return false;
  }
}
