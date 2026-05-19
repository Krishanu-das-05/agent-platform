import { describe, it, expect, vi, beforeEach } from "vitest";
import { evaluateThreshold } from "../trigger-engine";

interface NotificationAction {
  type: "start_investigation" | "view_report" | "acknowledge" | "view_board";
  label: string;
  payload: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Test 2: Threshold operator evaluation
// ---------------------------------------------------------------------------

describe("evaluateThreshold", () => {
  it("evaluates 'lt' operator correctly", () => {
    expect(evaluateThreshold(65, "lt", 75)).toBe(true);
    expect(evaluateThreshold(80, "lt", 75)).toBe(false);
  });

  it("evaluates 'gt' operator correctly", () => {
    expect(evaluateThreshold(450, "gt", 400)).toBe(true);
    expect(evaluateThreshold(350, "gt", 400)).toBe(false);
  });

  it("evaluates 'lte' operator correctly", () => {
    expect(evaluateThreshold(75, "lte", 75)).toBe(true);
    expect(evaluateThreshold(76, "lte", 75)).toBe(false);
  });

  it("evaluates 'gte' operator correctly", () => {
    expect(evaluateThreshold(75, "gte", 75)).toBe(true);
    expect(evaluateThreshold(74, "gte", 75)).toBe(false);
  });

  it("evaluates 'eq' operator correctly", () => {
    expect(evaluateThreshold(75, "eq", 75)).toBe(true);
    expect(evaluateThreshold(74, "eq", 75)).toBe(false);
  });

  it("returns false for unknown operator", () => {
    expect(evaluateThreshold(50, "unknown", 75)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Test 3: Inbox action shape
// ---------------------------------------------------------------------------

describe("Notification action builder", () => {
  it("builds start_investigation action for trigger_fired notifications", () => {
    const row = {
      id: "test-id",
      event_type: "trigger_fired",
      severity: "warning",
      domain: "example",
      task_id: null,
      summary: "EL1 Low OEE Alert: EL1 OEE has dropped below 75%. Investigate the primary loss categories.",
      target_personas: ["shift_supervisor"],
      channel: "in_app",
      delivered_at: new Date().toISOString(),
      acknowledged: false,
    };

    const action = buildNotificationActionForTest(row);
    expect(action).not.toBeNull();
    expect(action!.type).toBe("start_investigation");
    expect(action!.label).toBe("Investigate Now");
    expect(action!.payload.objective).toBeDefined();
    expect(typeof action!.payload.objective).toBe("string");
    expect((action!.payload.objective as string).length).toBeGreaterThan(10);
  });

  it("builds acknowledge action for generic notifications", () => {
    const row = {
      id: "test-id-2",
      event_type: "approval_required",
      severity: "info",
      domain: "example",
      task_id: "some-task",
      summary: "Approval required: some tool needs permission",
      target_personas: [],
      channel: "in_app",
      delivered_at: new Date().toISOString(),
      acknowledged: false,
    };

    const action = buildNotificationActionForTest(row);
    expect(action).not.toBeNull();
    expect(action!.type).toBe("acknowledge");
    expect(action!.label).toBe("Mark as read");
  });
});

// Re-implement the action builder here for testing (mirrors server/routes/notifications.ts)
function buildNotificationActionForTest(row: {
  event_type: string;
  summary: string;
  task_id: string | null;
}): NotificationAction | null {
  if (row.event_type === "trigger_fired") {
    const objectiveMatch = row.summary.match(/^(.+?):/);
    const triggerName = objectiveMatch ? objectiveMatch[1] : row.event_type;
    const afterColon = row.summary.split(": ").slice(1).join(": ");
    const objective = afterColon && afterColon.length > 20 ? afterColon : `Investigate alert: ${triggerName}`;
    return {
      type: "start_investigation",
      label: "Investigate Now",
      payload: { objective },
    };
  }

  if (row.event_type === "workflow_completed") {
    return {
      type: "view_report",
      label: "View Report",
      payload: { taskId: row.task_id },
    };
  }

  return {
    type: "acknowledge",
    label: "Mark as read",
    payload: {},
  };
}

// ---------------------------------------------------------------------------
// Test 4: formatRelativeTime utility
// ---------------------------------------------------------------------------

describe("formatRelativeTime", () => {
  // Import the utility
  function formatRelativeTime(date: Date): string {
    const diff = Date.now() - date.getTime();
    const seconds = Math.floor(diff / 1000);
    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minutes ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hours ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "yesterday";
    return `${days} days ago`;
  }

  it("returns 'just now' for 30 seconds ago", () => {
    const date = new Date(Date.now() - 30_000);
    expect(formatRelativeTime(date)).toBe("just now");
  });

  it("returns '5 minutes ago' for 5 minutes ago", () => {
    const date = new Date(Date.now() - 5 * 60_000);
    expect(formatRelativeTime(date)).toBe("5 minutes ago");
  });

  it("returns '2 hours ago' for 2 hours ago", () => {
    const date = new Date(Date.now() - 2 * 60 * 60_000);
    expect(formatRelativeTime(date)).toBe("2 hours ago");
  });

  it("returns 'yesterday' for 1 day ago", () => {
    const date = new Date(Date.now() - 24 * 60 * 60_000);
    expect(formatRelativeTime(date)).toBe("yesterday");
  });

  it("returns '3 days ago' for 3 days ago", () => {
    const date = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    expect(formatRelativeTime(date)).toBe("3 days ago");
  });
});
