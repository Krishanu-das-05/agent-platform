import { describe, it, expect, vi, beforeEach } from "vitest";
import { NerveTriggerEngine } from "../trigger-engine";
import type { QueryFn, WorkflowRunner, TriggerDefinitionRow } from "../trigger-engine";

function createMockQueryFn(triggers: TriggerDefinitionRow[], metricResult?: { value: number }): QueryFn {
  return vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes("FROM trigger_definitions")) {
      return { rows: triggers, rowCount: triggers.length };
    }
    if (sql.includes("INSERT INTO trigger_fire_log")) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("UPDATE trigger_fire_log")) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("UPDATE trigger_definitions")) {
      return { rows: [], rowCount: 1 };
    }
    // Metric query
    if (metricResult) {
      return { rows: [metricResult], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }) as QueryFn;
}

describe("NerveTriggerEngine", () => {
  let workflowRunner: WorkflowRunner;

  beforeEach(() => {
    workflowRunner = vi.fn(async () => {});
  });

  it("fires threshold trigger when condition is met and cooldown has elapsed", async () => {
    const trigger: TriggerDefinitionRow = {
      id: "trigger-1",
      name: "oee-drop",
      is_active: true,
      condition: {
        type: "metric_threshold",
        metricQuery: "SELECT CAST(oee AS NUMERIC) as value FROM kpi_shift_indicators ORDER BY date DESC LIMIT 1",
        operator: "lt",
        thresholdValue: 0.75,
      },
      action: {
        type: "run_investigation",
        objective: "Investigate OEE drop below 75%",
        agentId: "kpi_analyst",
      },
      cooldown_minutes: 60,
      last_fired_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours ago — cooldown elapsed
    };

    const queryFn = createMockQueryFn([trigger], { value: 0.68 }); // 0.68 < 0.75 → condition met
    const engine = new NerveTriggerEngine(queryFn, workflowRunner);

    await engine.evaluateThresholdTriggers();

    expect(workflowRunner).toHaveBeenCalledTimes(1);
    expect(workflowRunner).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerId: "trigger-1",
        triggerName: "oee-drop",
        metricValue: 0.68,
        conditionMet: true,
        objective: "Investigate OEE drop below 75%",
        agentId: "kpi_analyst",
      })
    );

    // Should have inserted fire log and updated trigger
    expect(queryFn).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO trigger_fire_log"),
      expect.any(Array)
    );
    expect(queryFn).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE trigger_definitions SET last_fired_at"),
      expect.any(Array)
    );
  });

  it("does NOT fire threshold trigger when within cooldown window", async () => {
    const trigger: TriggerDefinitionRow = {
      id: "trigger-2",
      name: "downtime-spike",
      is_active: true,
      condition: {
        type: "metric_threshold",
        metricQuery: "SELECT sum(downtime_duration) as value FROM downtime_events WHERE date = CURRENT_DATE",
        operator: "gt",
        thresholdValue: 3600,
      },
      action: {
        type: "run_investigation",
        objective: "Investigate downtime spike",
      },
      cooldown_minutes: 60,
      last_fired_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(), // 10 minutes ago — still in cooldown
    };

    const queryFn = createMockQueryFn([trigger], { value: 5000 }); // 5000 > 3600 → condition met, but cooldown blocks
    const engine = new NerveTriggerEngine(queryFn, workflowRunner);

    await engine.evaluateThresholdTriggers();

    expect(workflowRunner).not.toHaveBeenCalled();
  });

  it("schedule trigger correctly identifies a missed cron firing", async () => {
    // Cron: every hour on the hour ("0 * * * *")
    // Last fired 2 hours ago → should have fired at the top of last hour
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);

    const trigger: TriggerDefinitionRow = {
      id: "trigger-3",
      name: "hourly-report",
      is_active: true,
      condition: {
        type: "schedule",
        cron: "0 * * * *", // every hour
      },
      action: {
        type: "generate_report",
        objective: "Generate hourly production summary",
      },
      cooldown_minutes: 30,
      last_fired_at: twoHoursAgo.toISOString(),
    };

    const queryFn = createMockQueryFn([trigger]);
    const engine = new NerveTriggerEngine(queryFn, workflowRunner);

    // Verify the cron evaluation logic directly
    const shouldFire = engine.cronShouldHaveFired("0 * * * *", twoHoursAgo);
    expect(shouldFire).toBe(true);

    // Full evaluation should trigger the fire
    await engine.evaluateScheduleTriggers();
    expect(workflowRunner).toHaveBeenCalledTimes(1);
    expect(workflowRunner).toHaveBeenCalledWith(
      expect.objectContaining({
        triggerId: "trigger-3",
        triggerName: "hourly-report",
        metricValue: null,
        conditionMet: true,
        objective: "Generate hourly production summary",
      })
    );
  });
});
