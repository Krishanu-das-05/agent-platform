import { v4 as uuidv4 } from "uuid";
import { logAuditEntry } from "./audit-ledger";
import type { PendingApproval } from "./types";
import type { ActionTier, ApprovalDecision } from "../types/runtime-types";
import { getNotifier } from "../notifications/notifier";

// ---------------------------------------------------------------------------
// Approval Manager — Creates, resolves, and expires pending approvals
// Platform layer: uses injectable query function
// ---------------------------------------------------------------------------

type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

let queryFn: QueryFn | null = null;

export function setApprovalQueryFn(fn: QueryFn): void {
  queryFn = fn;
}

export async function createPendingApproval(params: {
  taskId: string;
  userId: string;
  agentId: string;
  toolName: string;
  tier: ActionTier;
  reason: string;
  toolInput: Record<string, unknown>;
}): Promise<string> {
  const id = uuidv4();

  if (!queryFn) {
    console.warn("[governance] Approval manager not initialized");
    return id;
  }

  try {
    await queryFn(
      `INSERT INTO pending_approvals (id, task_id, user_id, agent_id, tool_name, tier, reason, tool_input, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', NOW())
       ON CONFLICT (id) DO NOTHING`,
      [
        id,
        params.taskId,
        params.userId,
        params.agentId,
        params.toolName,
        params.tier,
        params.reason,
        JSON.stringify(params.toolInput),
      ]
    );

    void getNotifier().notify({
      type: "approval_required",
      title: "Action requires approval",
      body: `A tier-${params.tier} action "${params.toolName}" requires your approval.`,
      severity: "warning",
      taskId: params.taskId,
      metadata: { toolName: params.toolName, tier: params.tier, input: params.toolInput },
    });
  } catch (err) {
    console.warn("[governance] Failed to create pending approval:", err instanceof Error ? err.message : err);
  }

  return id;
}

export async function resolveApproval(
  approvalId: string,
  decision: ApprovalDecision
): Promise<void> {
  if (!queryFn) return;
  try {
    await queryFn(
      `UPDATE pending_approvals
       SET status = $2, resolved_at = NOW(), resolved_by = $3
       WHERE id = $1 AND status = 'pending'`,
      [approvalId, decision.decision === "approve" ? "approved" : "rejected", decision.userId]
    );

    const approval = await getApproval(approvalId);
    if (approval) {
      await logAuditEntry({
        taskId: approval.taskId,
        userId: decision.userId,
        agentId: approval.agentId,
        actionType: "approval",
        toolName: approval.toolName,
        tier: approval.tier,
        decision: decision.decision,
        reason: decision.reason || undefined,
      });
    }
  } catch (err) {
    console.warn("[governance] Failed to resolve approval:", err instanceof Error ? err.message : err);
  }
}

export async function getApproval(approvalId: string): Promise<PendingApproval | null> {
  if (!queryFn) return null;
  try {
    const result = await queryFn<{
      id: string;
      task_id: string;
      user_id: string;
      agent_id: string;
      tool_name: string;
      tier: number;
      reason: string;
      tool_input: string;
      status: string;
      created_at: string;
      resolved_at: string | null;
      resolved_by: string | null;
    }>(
      `SELECT * FROM pending_approvals WHERE id = $1`,
      [approvalId]
    );

    if (result.rows.length === 0) return null;
    const row = result.rows[0];

    return {
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      agentId: row.agent_id,
      toolName: row.tool_name,
      tier: row.tier as ActionTier,
      reason: row.reason,
      toolInput: typeof row.tool_input === "string" ? JSON.parse(row.tool_input) : row.tool_input,
      status: row.status as PendingApproval["status"],
      createdAt: row.created_at,
      resolvedAt: row.resolved_at || undefined,
      resolvedBy: row.resolved_by || undefined,
    };
  } catch {
    return null;
  }
}

export async function getPendingApprovals(userId?: string): Promise<PendingApproval[]> {
  if (!queryFn) return [];
  try {
    const sql = userId
      ? `SELECT * FROM pending_approvals WHERE status = 'pending' AND user_id = $1 ORDER BY created_at DESC`
      : `SELECT * FROM pending_approvals WHERE status = 'pending' ORDER BY created_at DESC`;
    const params = userId ? [userId] : [];

    const result = await queryFn<any>(sql, params);
    return result.rows.map((row: any) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      agentId: row.agent_id,
      toolName: row.tool_name,
      tier: row.tier as ActionTier,
      reason: row.reason,
      toolInput: typeof row.tool_input === "string" ? JSON.parse(row.tool_input) : row.tool_input,
      status: row.status,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at || undefined,
      resolvedBy: row.resolved_by || undefined,
    }));
  } catch {
    return [];
  }
}

export async function expireStaleApprovals(maxAgeMinutes: number = 60): Promise<number> {
  if (!queryFn) return 0;
  try {
    const result = await queryFn(
      `UPDATE pending_approvals
       SET status = 'expired', resolved_at = NOW()
       WHERE status = 'pending' AND created_at < NOW() - interval '${maxAgeMinutes} minutes'`
    );
    return result.rowCount || 0;
  } catch {
    return 0;
  }
}
