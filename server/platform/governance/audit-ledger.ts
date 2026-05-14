import type { AuditEntry } from "./types";

// ---------------------------------------------------------------------------
// Audit Ledger — Append-only immutable log
// Platform layer: uses injectable query function for DB independence
// ---------------------------------------------------------------------------

const PII_PATTERNS = [
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
  /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g,
];

function scrubPii(text: string | undefined): string | undefined {
  if (!text) return text;
  let result = text;
  for (const pattern of PII_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  return result;
}

type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

let queryFn: QueryFn | null = null;

export function setAuditQueryFn(fn: QueryFn): void {
  queryFn = fn;
}

export async function logAuditEntry(entry: AuditEntry): Promise<void> {
  if (!queryFn) {
    console.warn("[governance] Audit ledger not initialized — no query function set");
    return;
  }
  try {
    await queryFn(
      `INSERT INTO audit_ledger (task_id, user_id, agent_id, action_type, tool_name, tier, input_summary, output_summary, decision, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
      [
        entry.taskId,
        entry.userId,
        entry.agentId,
        entry.actionType,
        entry.toolName || null,
        entry.tier ?? null,
        scrubPii(entry.inputSummary) || null,
        scrubPii(entry.outputSummary) || null,
        entry.decision || null,
        entry.reason || null,
      ]
    );
  } catch (err) {
    console.warn("[governance] Failed to write audit entry:", err instanceof Error ? err.message : err);
  }
}

export async function getTaskAuditTrail(taskId: string): Promise<AuditEntry[]> {
  if (!queryFn) return [];
  try {
    const result = await queryFn<AuditEntry>(
      `SELECT task_id as "taskId", user_id as "userId", agent_id as "agentId",
              action_type as "actionType", tool_name as "toolName", tier,
              input_summary as "inputSummary", output_summary as "outputSummary",
              decision, reason
       FROM audit_ledger WHERE task_id = $1 ORDER BY created_at ASC`,
      [taskId]
    );
    return result.rows;
  } catch {
    return [];
  }
}

export async function getDailyAuditSummary(date: string): Promise<{
  totalActions: number;
  byTier: Record<number, number>;
  byAgent: Record<string, number>;
  blockedCount: number;
  escalatedCount: number;
}> {
  if (!queryFn) {
    return { totalActions: 0, byTier: { 0: 0, 1: 0, 2: 0 }, byAgent: {}, blockedCount: 0, escalatedCount: 0 };
  }
  try {
    const result = await queryFn<{ tier: number; agent_id: string; decision: string; cnt: number }>(
      `SELECT tier, agent_id, decision, count(*)::int as cnt
       FROM audit_ledger
       WHERE created_at >= $1::date AND created_at < ($1::date + interval '1 day')
       GROUP BY tier, agent_id, decision`,
      [date]
    );

    const byTier: Record<number, number> = { 0: 0, 1: 0, 2: 0 };
    const byAgent: Record<string, number> = {};
    let totalActions = 0;
    let blockedCount = 0;
    let escalatedCount = 0;

    for (const row of result.rows) {
      totalActions += row.cnt;
      if (row.tier !== null) byTier[row.tier] = (byTier[row.tier] || 0) + row.cnt;
      if (row.agent_id) byAgent[row.agent_id] = (byAgent[row.agent_id] || 0) + row.cnt;
      if (row.decision === "block") blockedCount += row.cnt;
      if (row.decision === "escalate") escalatedCount += row.cnt;
    }

    return { totalActions, byTier, byAgent, blockedCount, escalatedCount };
  } catch {
    return { totalActions: 0, byTier: { 0: 0, 1: 0, 2: 0 }, byAgent: {}, blockedCount: 0, escalatedCount: 0 };
  }
}
