# Databricks Lakebase — Service Principal Permissions

All SQL commands below should be run in the **Databricks SQL Editor** connected to `databricks_postgres` → `public` schema.

Replace the service principal ID with your own where applicable.

## Service Principal ID

```
3d93ab55-af41-4d15-9c3b-e8b78099dac8
```

---

## 1. Table & Sequence Permissions

Grant the service principal full access to existing tables and sequences:

```sql
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

## 2. Schema CREATE Permission

Required for `PostgresSaver` (LangGraph checkpoint library) to create its own tables:

```sql
GRANT CREATE ON SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

## 3. LangGraph Checkpoint Tables

The app checks whether checkpoint tables exist before calling `PostgresSaver.setup()`. If all 3 tables are present, `setup()` is skipped entirely — this avoids the "must be owner of table" error on Databricks where the service principal doesn't own the tables.

For first-time deployment, either let the app create them automatically (the service principal needs `CREATE ON SCHEMA public`), or create them manually:

```sql
CREATE TABLE IF NOT EXISTS public.checkpoints (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  checkpoint_id TEXT NOT NULL,
  parent_checkpoint_id TEXT,
  type TEXT,
  checkpoint JSONB NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE TABLE IF NOT EXISTS public.checkpoint_writes (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  checkpoint_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  channel TEXT NOT NULL,
  type TEXT,
  blob BYTEA,
  PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

CREATE TABLE IF NOT EXISTS public.checkpoint_blobs (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL,
  version TEXT NOT NULL,
  type TEXT,
  blob BYTEA,
  PRIMARY KEY (thread_id, checkpoint_ns, channel, version)
);
```

Then grant access:

```sql
GRANT ALL PRIVILEGES ON TABLE public.checkpoints TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT ALL PRIVILEGES ON TABLE public.checkpoint_writes TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT ALL PRIVILEGES ON TABLE public.checkpoint_blobs TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

## 4. Copilot Threads Table

```sql
CREATE TABLE IF NOT EXISTS public.copilot_threads (
  id SERIAL PRIMARY KEY,
  thread_id TEXT NOT NULL UNIQUE,
  title TEXT DEFAULT 'New Thread',
  preview TEXT DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT ALL PRIVILEGES ON TABLE public.copilot_threads TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT USAGE, SELECT ON SEQUENCE copilot_threads_id_seq TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

## 4b. Deep Agent Threads Table

```sql
CREATE TABLE IF NOT EXISTS public.deep_agent_threads (
  id SERIAL PRIMARY KEY,
  thread_id TEXT NOT NULL UNIQUE,
  user_id TEXT,
  title TEXT DEFAULT 'New Thread',
  preview TEXT DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

GRANT ALL PRIVILEGES ON TABLE public.deep_agent_threads TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT USAGE, SELECT ON SEQUENCE deep_agent_threads_id_seq TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

## 5. Quick Reference — Run All at Once

Copy and paste this entire block to grant all permissions in one go:

```sql
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
GRANT CREATE ON SCHEMA public TO "3d93ab55-af41-4d15-9c3b-e8b78099dac8";
```

---

## 6. Running Multiple Apps (Dev + Prod) on the Same Database

When running two Databricks Apps (e.g. `factorymind-dev` and `factorymind-prod`) that share the same Lakebase database, no new tables or schema changes are needed. Each app gets its own service principal via its resource binding, and only the new service principal needs permissions.

Run the same 3 grants for the new app's service principal ID:

```sql
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "<new-service-principal-id>";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "<new-service-principal-id>";
GRANT CREATE ON SCHEMA public TO "<new-service-principal-id>";
```

Replace `<new-service-principal-id>` with the UUID shown in the Databricks App's resource binding configuration.

### Shared data consideration

Both apps will read and write to the same tables, including:
- **Production data** (`kpi_shift_indicators`, `downtime_events`, `screw_measurements`) — read-only by the app, so no conflict
- **Copilot threads** (`copilot_threads`) — conversations started in dev will be visible in prod and vice versa
- **Checkpoint tables** (`checkpoints`, `checkpoint_writes`, `checkpoint_blobs`) — LangGraph conversation state is shared

If you need full isolation between dev and prod copilot conversations, use separate Lakebase databases. For most use cases, sharing is fine since the same team uses both environments.
