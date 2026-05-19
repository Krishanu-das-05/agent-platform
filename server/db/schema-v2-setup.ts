import { query } from "./connection";

// ---------------------------------------------------------------------------
// Schema V2 Setup — Creates tables needed by the new Agent Runtime system
// ---------------------------------------------------------------------------

async function safeQuery(sql: string, label?: string): Promise<void> {
  try {
    await query(sql);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("must be owner") || msg.includes("already exists")) {
      if (label) console.log(`[db] Skipping ${label} — already exists (owned by another role)`);
    } else {
      throw err;
    }
  }
}

async function ensureChatMessagesTable(): Promise<void> {
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public.chat_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        thread_id TEXT NOT NULL,
        user_id TEXT NOT NULL DEFAULT 'anonymous',
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        blocks JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await query(`
      CREATE INDEX IF NOT EXISTS chat_messages_thread_idx
      ON public.chat_messages(thread_id, created_at)
    `);
    console.log("[db] chat_messages table ready");
  } catch (err) {
    console.warn("[db] Non-fatal: chat_messages setup:", err instanceof Error ? err.message : err);
  }
}

export async function ensureSchemaV2(): Promise<void> {
  const { rows: [{ cnt }] } = await query<{ cnt: number }>(
    `SELECT count(*)::int as cnt FROM information_schema.tables
     WHERE table_schema = 'public'
     AND table_name IN ('runtime_tasks', 'feature_flags', 'user_personas', 'pending_approvals', 'workflows', 'trigger_definitions', 'skills_v2')`
  );

  if (cnt >= 7) {
    console.log("[db] Schema V2 tables exist — skipping setup");
    await ensureFeatureFlagsEnabled();
    await ensureChatMessagesTable();
    return;
  }

  console.log(`[db] Found ${cnt}/7 V2 tables — running schema-v2 setup`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.user_personas (
      id SERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      persona_type TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "user_personas");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_user_personas_user_id ON public.user_personas(user_id)`);
  await safeQuery(`CREATE UNIQUE INDEX IF NOT EXISTS idx_user_personas_user_persona ON public.user_personas(user_id, persona_type)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.runtime_tasks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      priority INTEGER NOT NULL DEFAULT 1000000,
      objective TEXT NOT NULL,
      state JSONB,
      iteration INTEGER NOT NULL DEFAULT 0,
      confidence REAL NOT NULL DEFAULT 0,
      max_iterations INTEGER NOT NULL DEFAULT 20,
      started_at TIMESTAMPTZ,
      last_activity_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      result JSONB,
      error TEXT,
      parent_task_id UUID,
      trigger_name TEXT
    )
  `, "runtime_tasks");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_runtime_tasks_status ON public.runtime_tasks(status)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_runtime_tasks_user_id ON public.runtime_tasks(user_id)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_runtime_tasks_thread_id ON public.runtime_tasks(thread_id)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.feature_flags (
      id SERIAL PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL DEFAULT 'false',
      description TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "feature_flags");

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.config_budgets (
      id SERIAL PRIMARY KEY,
      domain TEXT NOT NULL UNIQUE,
      daily_limit_usd REAL NOT NULL DEFAULT 50.0,
      current_spend_usd REAL NOT NULL DEFAULT 0.0,
      reset_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "config_budgets");

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.tool_embeddings (
      id SERIAL PRIMARY KEY,
      tool_name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      domain TEXT NOT NULL,
      embedding JSONB,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "tool_embeddings");

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.audit_ledger (
      id SERIAL PRIMARY KEY,
      task_id UUID,
      user_id TEXT,
      agent_id TEXT,
      action_type TEXT NOT NULL,
      tool_name TEXT,
      tier INTEGER,
      input_summary TEXT,
      output_summary TEXT,
      decision TEXT,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "audit_ledger");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_audit_ledger_task_id ON public.audit_ledger(task_id)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_audit_ledger_created_at ON public.audit_ledger(created_at)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.pending_approvals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      task_id UUID NOT NULL,
      user_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      tier INTEGER NOT NULL,
      reason TEXT NOT NULL,
      tool_input JSONB,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ,
      resolved_by TEXT
    )
  `, "pending_approvals");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_pending_approvals_status ON public.pending_approvals(status)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_pending_approvals_task_id ON public.pending_approvals(task_id)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.skills_v2 (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      content TEXT NOT NULL,
      type TEXT NOT NULL,
      domain TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_by_user_id TEXT,
      use_count INTEGER NOT NULL DEFAULT 0,
      accuracy_feedback REAL,
      corroboration_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TIMESTAMPTZ,
      tags JSONB NOT NULL DEFAULT '[]',
      embedding TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "skills_v2");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_skills_v2_domain ON public.skills_v2(domain)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_skills_v2_type ON public.skills_v2(type)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_skills_v2_created_by ON public.skills_v2(created_by)`);
  await safeQuery(`CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_v2_name_version ON public.skills_v2(name, version)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.insight_vault (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      insight_type TEXT NOT NULL,
      domain TEXT NOT NULL,
      affected_stations JSONB NOT NULL DEFAULT '[]',
      affected_shifts JSONB NOT NULL DEFAULT '[]',
      source_tasks JSONB NOT NULL DEFAULT '[]',
      evidence_strength TEXT NOT NULL DEFAULT 'weak',
      first_observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_corroborated_at TIMESTAMPTZ,
      corroboration_count INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      verified_by TEXT,
      verified_at TIMESTAMPTZ,
      rejection_reason TEXT,
      valid_from TIMESTAMPTZ,
      valid_until TIMESTAMPTZ,
      is_evergreen BOOLEAN NOT NULL DEFAULT true,
      tags JSONB NOT NULL DEFAULT '[]',
      embedding TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "insight_vault");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_insight_vault_domain ON public.insight_vault(domain)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_insight_vault_type ON public.insight_vault(insight_type)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_insight_vault_status ON public.insight_vault(verification_status)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.trigger_definitions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_by_user_id TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      condition JSONB NOT NULL,
      action JSONB NOT NULL,
      cooldown_minutes INTEGER NOT NULL DEFAULT 60,
      last_fired_at TIMESTAMPTZ,
      notify_personas JSONB NOT NULL DEFAULT '[]',
      notify_channels JSONB NOT NULL DEFAULT '[]',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "trigger_definitions");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_trigger_definitions_active ON public.trigger_definitions(is_active)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.trigger_fire_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      trigger_id UUID NOT NULL,
      trigger_name TEXT NOT NULL,
      fired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      metric_value REAL,
      task_id UUID,
      status TEXT NOT NULL DEFAULT 'fired'
    )
  `, "trigger_fire_log");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_trigger_fire_log_trigger_id ON public.trigger_fire_log(trigger_id)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_trigger_fire_log_fired_at ON public.trigger_fire_log(fired_at)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.workflows (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'bot',
      is_active BOOLEAN NOT NULL DEFAULT false,
      created_by TEXT NOT NULL DEFAULT 'user',
      created_by_user_id TEXT,
      definition JSONB NOT NULL,
      run_count INTEGER NOT NULL DEFAULT 0,
      last_run_at TIMESTAMPTZ,
      last_run_status TEXT,
      avg_duration_ms INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "workflows");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_workflows_active ON public.workflows(is_active)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_workflows_created_by ON public.workflows(created_by_user_id)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.workflow_runs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      workflow_id UUID NOT NULL,
      triggered_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      result JSONB,
      error TEXT
    )
  `, "workflow_runs");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow_id ON public.workflow_runs(workflow_id)`);
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_workflow_runs_status ON public.workflow_runs(status)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.notification_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      domain TEXT,
      task_id UUID,
      summary TEXT NOT NULL,
      target_personas JSONB NOT NULL DEFAULT '[]',
      channel TEXT NOT NULL,
      delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      acknowledged BOOLEAN NOT NULL DEFAULT false
    )
  `, "notification_log");

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.boards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT NOT NULL DEFAULT 'default',
      owner_id TEXT NOT NULL DEFAULT 'anonymous',
      layout_config JSONB NOT NULL DEFAULT '[]',
      widgets JSONB NOT NULL DEFAULT '[]',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "boards");

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.chat_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'anonymous',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      blocks JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "chat_messages");
  await safeQuery(`CREATE INDEX IF NOT EXISTS chat_messages_thread_idx ON public.chat_messages(thread_id, created_at)`);

  await safeQuery(`
    CREATE TABLE IF NOT EXISTS public.capability_telemetry (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      execution_count INTEGER NOT NULL DEFAULT 0,
      avg_latency_ms INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      failure_count INTEGER NOT NULL DEFAULT 0,
      last_executed_at TIMESTAMPTZ,
      last_error TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `, "capability_telemetry");
  await safeQuery(`CREATE INDEX IF NOT EXISTS idx_capability_telemetry_category ON public.capability_telemetry(category)`);

  await safeQuery(`
    INSERT INTO feature_flags (key, value, description)
    VALUES
      ('USE_NEW_RUNTIME', 'true', 'Enable new agent runtime system'),
      ('NERVE_SYSTEM_ENABLED', 'true', 'Enable autonomous nerve system triggers'),
      ('MISSION_CONTROL_ENABLED', 'true', 'Enable mission control UI'),
      ('WORKFLOW_BUILDER_ENABLED', 'true', 'Enable workflow builder UI'),
      ('INSIGHT_VAULT_ENABLED', 'true', 'Enable L4 insight vault')
    ON CONFLICT (key) DO NOTHING
  `, "feature_flags seed");

  await ensureFeatureFlagsEnabled();
  await ensureChatMessagesTable();

  console.log("[db] Schema V2 setup complete");
}

async function ensureFeatureFlagsEnabled(): Promise<void> {
  try {
    await query(`
      UPDATE feature_flags
      SET value = 'true'
      WHERE key IN (
        'USE_NEW_RUNTIME',
        'NERVE_SYSTEM_ENABLED',
        'INSIGHT_VAULT_ENABLED',
        'MISSION_CONTROL_ENABLED',
        'WORKFLOW_BUILDER_ENABLED'
      ) AND value = 'false'
    `);
  } catch (err) {
    console.warn("[db] Non-fatal: could not update feature flags:", err instanceof Error ? err.message : err);
  }
}
