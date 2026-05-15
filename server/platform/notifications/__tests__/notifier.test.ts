import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockQueryFn = vi.fn(async () => ({ rows: [], rowCount: 1 }));

vi.mock("../../notifications/notifier", async (importOriginal) => {
  const actual = await importOriginal() as any;
  return actual;
});

import { initNotifier, getNotifier } from "../notifier";
import type { NotificationEvent } from "../notifier";

describe("Notifier", () => {
  beforeEach(() => {
    mockQueryFn.mockClear();
    initNotifier(mockQueryFn);
    delete process.env.NOTIFICATION_WEBHOOK_URL;
    delete process.env.SMTP_HOST;
  });

  it("writes to notification_log with correct fields", async () => {
    const event: NotificationEvent = {
      type: "workflow_completed",
      title: "Workflow done",
      body: "The workflow finished successfully.",
      severity: "info",
      workflowId: "wf-123",
      metadata: { notifyPersonas: ["sales_director"] },
    };

    await getNotifier().notify(event);

    expect(mockQueryFn).toHaveBeenCalledTimes(1);
    const [sql, params] = mockQueryFn.mock.calls[0];
    expect(sql).toContain("INSERT INTO notification_log");
    expect(params[1]).toBe("workflow_completed");
    expect(params[2]).toBe("info");
    expect(params[5]).toContain("Workflow done");
    expect(JSON.parse(params[6] as string)).toEqual(["sales_director"]);
  });

  it("calls webhook URL when NOTIFICATION_WEBHOOK_URL is set", async () => {
    process.env.NOTIFICATION_WEBHOOK_URL = "https://hooks.example.com/test";

    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", mockFetch);

    const event: NotificationEvent = {
      type: "trigger_fired",
      title: "Alert",
      body: "Threshold breached",
      severity: "warning",
      triggerId: "t-1",
    };

    await getNotifier().notify(event);

    expect(mockFetch).toHaveBeenCalledWith(
      "https://hooks.example.com/test",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("factorymind-platform"),
      })
    );

    vi.unstubAllGlobals();
  });

  it("does not throw when webhook URL returns 500", async () => {
    process.env.NOTIFICATION_WEBHOOK_URL = "https://hooks.example.com/broken";

    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal("fetch", mockFetch);

    const event: NotificationEvent = {
      type: "workflow_failed",
      title: "Failure",
      body: "Something broke",
      severity: "critical",
    };

    await expect(getNotifier().notify(event)).resolves.toBeUndefined();

    vi.unstubAllGlobals();
  });
});
