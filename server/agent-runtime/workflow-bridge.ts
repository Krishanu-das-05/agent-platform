import { v4 as uuidv4 } from "uuid";
import { query } from "../db/connection";
import { runTask } from "./index";

export interface WorkflowRunResult {
  runId: string;
  status: string;
  summary?: string;
  blocks?: unknown[];
  durationMs?: number;
}

export async function triggerWorkflowRun(
  workflowId: string,
  context: Record<string, unknown>
): Promise<{ runId: string }> {
  const wfResult = await query<{ id: string; name: string; definition: any }>(
    `SELECT id, name, definition FROM workflows WHERE id = $1`,
    [workflowId]
  );

  if (wfResult.rows.length === 0) {
    throw new Error(`Workflow not found: ${workflowId}`);
  }

  const workflow = wfResult.rows[0];
  const runId = uuidv4();

  await query(
    `INSERT INTO workflow_runs (id, workflow_id, triggered_by, status, started_at)
     VALUES ($1, $2, $3, 'running', NOW())`,
    [runId, workflowId, context.source || "hybrid_chat"]
  );

  const objective = workflow.definition?.action?.objective || workflow.name;

  runTask({
    objective,
    taskType: "workflow_execution",
    userId: "workflow-system",
    threadId: runId,
    agentId: workflow.definition?.action?.agentId || "orchestrator",
    modelPreset: "standard",
  }).then(async (result) => {
    await query(
      `UPDATE workflow_runs SET status = 'completed', completed_at = NOW(), result = $2 WHERE id = $1`,
      [runId, JSON.stringify(result)]
    );
    await query(
      `UPDATE workflows SET run_count = run_count + 1, last_run_at = NOW(), last_run_status = 'completed' WHERE id = $1`,
      [workflowId]
    );
  }).catch(async (err) => {
    await query(
      `UPDATE workflow_runs SET status = 'failed', completed_at = NOW(), error = $2 WHERE id = $1`,
      [runId, err instanceof Error ? err.message : String(err)]
    );
    await query(
      `UPDATE workflows SET run_count = run_count + 1, last_run_at = NOW(), last_run_status = 'failed' WHERE id = $1`,
      [workflowId]
    );
  });

  return { runId };
}

export async function waitForWorkflowRun(
  runId: string,
  timeoutMs: number = 60000
): Promise<WorkflowRunResult> {
  const deadline = Date.now() + timeoutMs;
  const pollInterval = 2000;

  while (Date.now() < deadline) {
    const result = await query<{ status: string; result: any; error: string | null; started_at: string; completed_at: string | null }>(
      `SELECT status, result, error, started_at, completed_at FROM workflow_runs WHERE id = $1`,
      [runId]
    );

    if (result.rows.length === 0) {
      throw new Error(`Workflow run not found: ${runId}`);
    }

    const run = result.rows[0];

    if (run.status === "completed") {
      const data = run.result || {};
      const durationMs = run.completed_at && run.started_at
        ? new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
        : 0;

      return {
        runId,
        status: "completed",
        summary: data.summary || "Workflow completed successfully.",
        blocks: data.blocks ?? [],
        durationMs,
      };
    }

    if (run.status === "failed") {
      throw new Error(run.error || "Workflow run failed");
    }

    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  return {
    runId,
    status: "timeout",
    summary: "Workflow is still running. Results will be available later.",
    blocks: [],
    durationMs: timeoutMs,
  };
}
