import { v4 as uuidv4 } from "uuid";

export interface NotificationEvent {
  type: 'workflow_completed' | 'workflow_failed' | 'trigger_fired'
    | 'approval_required' | 'approval_expired';
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  persona?: string;
  taskId?: string;
  workflowId?: string;
  triggerId?: string;
  metadata?: Record<string, unknown>;
}

type QueryFn = (sql: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number }>;

class Notifier {
  private queryFn: QueryFn;

  constructor(queryFn: QueryFn) {
    this.queryFn = queryFn;
  }

  async notify(event: NotificationEvent): Promise<void> {
    await this.deliverInApp(event);
    await this.deliverWebhook(event);
    await this.deliverEmail(event);
  }

  private async deliverInApp(event: NotificationEvent): Promise<void> {
    try {
      const id = uuidv4();
      const targetPersonas = event.metadata?.notifyPersonas ?? (event.persona ? [event.persona] : []);
      await this.queryFn(
        `INSERT INTO notification_log (id, event_type, severity, domain, task_id, summary, target_personas, channel, delivered_at, acknowledged)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'in_app', NOW(), false)`,
        [
          id,
          event.type,
          event.severity,
          process.env.ACTIVE_DOMAIN || 'factorymind',
          event.taskId || event.workflowId || event.triggerId || null,
          `${event.title}: ${event.body}`,
          JSON.stringify(targetPersonas),
        ]
      );
    } catch (err) {
      console.warn("[Notifier] Failed to write in-app notification:", err instanceof Error ? err.message : err);
    }
  }

  private async deliverWebhook(event: NotificationEvent): Promise<void> {
    const webhookUrl = process.env.NOTIFICATION_WEBHOOK_URL;
    if (!webhookUrl) return;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event,
          timestamp: new Date().toISOString(),
          source: "factorymind-platform",
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!res.ok) {
        console.warn(`[Notifier] Webhook returned ${res.status}`);
      }
    } catch (err) {
      console.warn("[Notifier] Webhook delivery failed:", err instanceof Error ? err.message : err);
    }
  }

  private async deliverEmail(event: NotificationEvent): Promise<void> {
    if (!process.env.SMTP_HOST) return;

    // TODO: implement with nodemailer
    console.log(`[Notifier] Email delivery not yet implemented - would send to ${event.persona ?? 'all'} re: ${event.title}`);
  }
}

let _notifier: Notifier | null = null;

export function initNotifier(queryFn: QueryFn): void {
  _notifier = new Notifier(queryFn);
}

export function getNotifier(): Notifier {
  if (!_notifier) {
    _notifier = new Notifier(async () => ({ rows: [], rowCount: 0 }));
    console.warn("[Notifier] Not initialized with a query function, notifications will be lost");
  }
  return _notifier;
}
