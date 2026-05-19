import { query } from "../../db/connection";

export async function seedDefaultTriggers(): Promise<void> {
  const triggers = [
    {
      id: "metric-threshold-example",
      name: "Metric Below Threshold",
      description: "Fires when a monitored metric drops below the configured threshold",
      is_active: true,
      condition: {
        type: "metric_threshold",
        metricQuery: `SELECT 85.0 as value`,
        operator: "lt",
        thresholdValue: 80,
      },
      action: {
        type: "run_investigation",
        objective: "A monitored metric has dropped below threshold. Investigate the cause and recommend corrective action.",
        agentId: "orchestrator",
      },
      cooldown_minutes: 360,
      notify_personas: ["admin"],
      severity: "high",
    },
    {
      id: "daily-summary-schedule",
      name: "Daily Summary Report",
      description: "Generates a daily summary report every morning at 09:00",
      is_active: true,
      condition: {
        type: "schedule",
        cron: "0 9 * * *",
      },
      action: {
        type: "generate_report",
        objective: "Generate a daily summary of system health. Review key metrics, flag any anomalies from the past 24 hours, and provide recommendations.",
        agentId: "orchestrator",
      },
      cooldown_minutes: 60,
      notify_personas: ["admin", "operator"],
      severity: "info",
    },
  ];

  for (const trigger of triggers) {
    try {
      await query(
        `INSERT INTO trigger_definitions
          (id, name, description, is_active, condition, action, cooldown_minutes, notify_personas)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (name) DO UPDATE SET
          description = EXCLUDED.description,
          condition = EXCLUDED.condition,
          action = EXCLUDED.action,
          is_active = EXCLUDED.is_active,
          cooldown_minutes = EXCLUDED.cooldown_minutes,
          notify_personas = EXCLUDED.notify_personas`,
        [
          trigger.id,
          trigger.name,
          trigger.description,
          trigger.is_active,
          JSON.stringify(trigger.condition),
          JSON.stringify(trigger.action),
          trigger.cooldown_minutes,
          JSON.stringify(trigger.notify_personas),
        ]
      );
      console.log(`[nerve] Seeded trigger: ${trigger.name}`);
    } catch (err) {
      console.warn(
        `[nerve] Failed to seed ${trigger.id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }
}
