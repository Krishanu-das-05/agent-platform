import type { Express, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { query } from "../db/connection";
import { resolveUserId } from "../auth/identity";
import { runTask } from "../agent-runtime/index";
import type { AgentSpecialization } from "../agent-runtime/types";
import { getFeatureFlags } from "../config/feature-flags";
import { getWorkflowCompiler } from "./workflow-init";
import { getNotifier } from "../platform/notifications/notifier";
import { registerWorkflowAsCapability } from "../platform/capabilities/capability-loader";

export interface WorkflowDefinition {
  trigger: {
    type: "metric_threshold" | "schedule" | "manual";
    metric?: string;
    operator?: "lt" | "gt" | "eq";
    threshold?: number;
    schedule?: string;
  };
  action: {
    type: "run_investigation" | "generate_report" | "send_notification";
    objective: string;
    agentId?: AgentSpecialization;
    notifyPersonas?: string[];
  };
}

interface WorkflowRow {
  id: string;
  name: string;
  description: string;
  icon: string;
  is_active: boolean;
  created_by: string;
  created_by_user_id: string | null;
  definition: WorkflowDefinition;
  run_count: number;
  last_run_at: string | null;
  last_run_status: string | null;
  avg_duration_ms: number | null;
  created_at: string;
  updated_at: string;
}

interface WorkflowRunRow {
  id: string;
  workflow_id: string;
  triggered_by: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  result: unknown;
  error: string | null;
}

// Rate limiter: 5 compile requests per minute per IP
const compileRequests = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const max = 5;

  let timestamps = compileRequests.get(ip) || [];
  timestamps = timestamps.filter(t => now - t < windowMs);
  compileRequests.set(ip, timestamps);

  if (timestamps.length >= max) return true;
  timestamps.push(now);
  return false;
}

export function registerWorkflowRoutes(app: Express): void {
  // --- Workflow Compile (natural language → definition) ---
  app.post("/api/workflows/compile", async (req: Request, res: Response) => {
    try {
      const flags = await getFeatureFlags();
      if (!flags.workflowBuilderEnabled) {
        return res.status(403).json({ error: "Workflow builder is not enabled" });
      }

      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (isRateLimited(ip)) {
        return res.status(429).json({ error: "Rate limit exceeded. Max 5 compile requests per minute." });
      }

      const { naturalLanguage, authorPersona } = req.body;
      if (!naturalLanguage || typeof naturalLanguage !== "string") {
        return res.status(400).json({ error: "naturalLanguage (string) is required" });
      }
      if (naturalLanguage.length < 10 || naturalLanguage.length > 2000) {
        return res.status(400).json({ error: "naturalLanguage must be between 10 and 2000 characters" });
      }

      const compiler = getWorkflowCompiler();
      const result = await compiler.compile({ naturalLanguage, authorPersona });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Compilation failed" });
    }
  });

  app.get("/api/workflows", async (req: Request, res: Response) => {
    try {
      const result = await query<WorkflowRow>(
        `SELECT * FROM workflows ORDER BY updated_at DESC`
      );
      res.json(result.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch workflows" });
    }
  });

  app.post("/api/workflows", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const { name, description, icon, definition } = req.body;

      if (!name || !description || !definition) {
        return res.status(400).json({ error: "name, description, and definition are required" });
      }

      const id = uuidv4();
      await query(
        `INSERT INTO workflows (id, name, description, icon, is_active, created_by_user_id, definition, created_at, updated_at)
         VALUES ($1, $2, $3, $4, false, $5, $6, NOW(), NOW())`,
        [id, name, description, icon || "bot", userId, JSON.stringify(definition)]
      );

      registerWorkflowAsCapability(id, name, description, definition).catch(() => {});

      res.status(201).json({ id, name, description, icon: icon || "bot", is_active: false, definition });
    } catch (err) {
      res.status(500).json({ error: "Failed to create workflow" });
    }
  });

  app.get("/api/workflows/:id", async (req: Request, res: Response) => {
    try {
      const result = await query<WorkflowRow>(
        `SELECT * FROM workflows WHERE id = $1`,
        [req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Workflow not found" });
      }

      const runs = await query<WorkflowRunRow>(
        `SELECT * FROM workflow_runs WHERE workflow_id = $1 ORDER BY started_at DESC LIMIT 20`,
        [req.params.id]
      );

      res.json({ ...result.rows[0], runs: runs.rows });
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch workflow" });
    }
  });

  app.put("/api/workflows/:id", async (req: Request, res: Response) => {
    try {
      const { name, description, icon, definition } = req.body;
      const sets: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      if (name) { sets.push(`name = $${idx++}`); params.push(name); }
      if (description) { sets.push(`description = $${idx++}`); params.push(description); }
      if (icon) { sets.push(`icon = $${idx++}`); params.push(icon); }
      if (definition) { sets.push(`definition = $${idx++}`); params.push(JSON.stringify(definition)); }

      if (sets.length === 0) {
        return res.status(400).json({ error: "No fields to update" });
      }

      sets.push(`updated_at = NOW()`);
      params.push(req.params.id);

      await query(
        `UPDATE workflows SET ${sets.join(", ")} WHERE id = $${idx}`,
        params as any
      );

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to update workflow" });
    }
  });

  app.delete("/api/workflows/:id", async (req: Request, res: Response) => {
    try {
      await query(
        `UPDATE workflows SET is_active = false, updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to delete workflow" });
    }
  });

  app.post("/api/workflows/:id/toggle", async (req: Request, res: Response) => {
    try {
      const result = await query<{ is_active: boolean }>(
        `UPDATE workflows SET is_active = NOT is_active, updated_at = NOW()
         WHERE id = $1 RETURNING is_active`,
        [req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Workflow not found" });
      }
      res.json({ is_active: result.rows[0].is_active });
    } catch (err) {
      res.status(500).json({ error: "Failed to toggle workflow" });
    }
  });

  app.post("/api/workflows/:id/run", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const wfResult = await query<WorkflowRow>(
        `SELECT * FROM workflows WHERE id = $1`,
        [req.params.id]
      );
      if (wfResult.rows.length === 0) {
        return res.status(404).json({ error: "Workflow not found" });
      }

      const workflow = wfResult.rows[0];
      const def: WorkflowDefinition = typeof workflow.definition === "string"
        ? JSON.parse(workflow.definition)
        : workflow.definition;

      const runId = uuidv4();
      await query(
        `INSERT INTO workflow_runs (id, workflow_id, triggered_by, status, started_at)
         VALUES ($1, $2, $3, 'running', NOW())`,
        [runId, workflow.id, userId]
      );

      res.json({ runId, status: "running" });

      executeWorkflowAsync(workflow.id, runId, def, userId).catch((err) => {
        console.error("[workflows] Async execution failed:", err);
      });
    } catch (err) {
      res.status(500).json({ error: "Failed to run workflow" });
    }
  });

  app.get("/api/workflows/:id/runs", async (req: Request, res: Response) => {
    try {
      const result = await query<WorkflowRunRow>(
        `SELECT * FROM workflow_runs WHERE workflow_id = $1 ORDER BY started_at DESC LIMIT 50`,
        [req.params.id]
      );
      res.json(result.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch workflow runs" });
    }
  });
}

async function executeWorkflowAsync(
  workflowId: string,
  runId: string,
  definition: WorkflowDefinition,
  userId: string
): Promise<void> {
  const startMs = Date.now();

  try {
    const result = await runTask({
      taskType: "workflow_execution",
      objective: definition.action.objective,
      userId,
      threadId: runId,
      agentId: definition.action.agentId || "orchestrator",
      modelPreset: "standard",
    });

    const durationMs = Date.now() - startMs;
    const runStatus = result.status === "done" ? "completed" : "failed";

    await query(
      `UPDATE workflow_runs SET status = $1, completed_at = NOW(), result = $2 WHERE id = $3`,
      [runStatus, JSON.stringify(result), runId]
    );

    await query(
      `UPDATE workflows SET
         run_count = run_count + 1,
         last_run_at = NOW(),
         last_run_status = $1,
         avg_duration_ms = COALESCE((avg_duration_ms * run_count + $2) / (run_count + 1), $2),
         updated_at = NOW()
       WHERE id = $3`,
      [runStatus, durationMs, workflowId]
    );

    void getNotifier().notify({
      type: runStatus === "completed" ? "workflow_completed" : "workflow_failed",
      title: runStatus === "completed"
        ? `Workflow completed: ${definition.action.objective}`
        : `Workflow failed: ${definition.action.objective}`,
      body: runStatus === "completed"
        ? `Workflow completed successfully.`
        : `Workflow failed: ${result.error ?? 'Unknown error'}`,
      severity: runStatus === "failed" ? "warning" : "info",
      workflowId,
      taskId: runId,
      metadata: { notifyPersonas: definition.action.notifyPersonas ?? [] },
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown error";
    await query(
      `UPDATE workflow_runs SET status = 'failed', completed_at = NOW(), error = $1 WHERE id = $2`,
      [errorMsg, runId]
    );
    await query(
      `UPDATE workflows SET run_count = run_count + 1, last_run_at = NOW(), last_run_status = 'failed', updated_at = NOW() WHERE id = $1`,
      [workflowId]
    );

    void getNotifier().notify({
      type: "workflow_failed",
      title: `Workflow failed: ${definition.action.objective}`,
      body: `Workflow failed: ${errorMsg}`,
      severity: "warning",
      workflowId,
      taskId: runId,
      metadata: { notifyPersonas: definition.action.notifyPersonas ?? [] },
    });
  }
}
