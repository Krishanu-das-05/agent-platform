# Databricks Apps — Build, Sync & Deploy

> Last updated: 2026-04-08

## Prerequisites

- Databricks CLI installed via WinGet
- Profile `cs` configured for your workspace
- Service principal permissions granted (see `DATABRICKS_PERMISSIONS.md`)

## CLI Path (PowerShell)

```powershell
$dbx = "C:\Users\BALRAMC\AppData\Local\Microsoft\WinGet\Packages\Databricks.DatabricksCLI_Microsoft.Winget.Source_8wekyb3d8bbwe\databricks.exe"
```

---

## Deployment Targets

| Target | Workspace Path | App Name | Purpose |
|--------|---------------|----------|---------|
| Production | `/Workspace/Users/balramc@apac.corpdir.net/factorymind` | `factorymindv3` | Stable release |
| Dev/POC | `/Workspace/Users/balramc@apac.corpdir.net/factorymind_dev` | `factorymind-poc-dev` | Testing changes |

Replace the paths and app names below with the target you're deploying to.

---

## Full Deployment Flow

### Step 1: Prepare package.json build script

Databricks Apps auto-runs `npm run build` during deployment. Since `tsx` is a dev dependency and isn't installed in production, you need to modify the build script so it exits cleanly when `tsx` is missing.

Change the `build` script in your **local** `package.json`:

```json
"build": "node --input-type=commonjs -e \"try{require('child_process').execSync('tsx script/build.ts',{stdio:'inherit'})}catch(e){if(e.status===127)process.exit(0);process.exit(e.status||1)}\"",
```

This way:
- **Locally**: `tsx` is installed, build runs normally
- **On Databricks**: `tsx` is NOT installed (production install), script exits with code 0 (success), your pre-built `dist/` is used as-is

### Step 2: Build locally

```powershell
npm run build
```

This creates `dist/index.cjs` (server bundle) and `dist/public/` (frontend assets).

### Step 3: Verify `.gitignore` exclusions

`databricks sync` respects `.gitignore`. Two files **must NOT** be gitignored:

| File | Why |
|------|-----|
| `dist/` | Contains the built server + client bundles. Without it the app crashes with "Cannot find module dist/index.cjs". |
| `app.yaml` | Contains env vars. If gitignored, env vars from a stale workspace copy are used and new vars (e.g. `DEEP_*`) never reach the runtime. |

Verify both are **commented out or absent** in `.gitignore`:

```powershell
type .gitignore | findstr /i "dist app.yaml"
# Should show lines starting with "#" or no output
```

> **Critical gotcha discovered 2026-04-08**: `app.yaml` was in `.gitignore`, causing `DEEP_AZURE_OPENAI_ENDPOINT`, `DEEP_AZURE_OPENAI_API_KEY`, and `DEEP_AGENT_MODEL` to be permanently UNSET on deployment. The app fell back to `gpt-4.1` (no reasoning) instead of `gpt-5.4`. Fix: comment out `app.yaml` in `.gitignore`.

### Step 4: Create workspace directory (first time only)

```powershell
& $dbx workspace mkdirs /Workspace/Users/balramc@apac.corpdir.net/factorymind_dev --profile cs
```

### Step 5: Sync to Workspace

```powershell
& $dbx sync . /Workspace/Users/balramc@apac.corpdir.net/factorymind_dev --full --exclude .git --exclude node_modules --exclude .env --exclude "*.log" --exclude attached_assets --exclude .agents --exclude .local --profile cs
```

### Step 6: Deploy

> **Important**: `databricks sync` only uploads files. Environment variables defined in `app.yaml` are **only applied** when you run `databricks apps deploy`. If you change env vars in `app.yaml`, you MUST deploy (not just sync) for them to take effect.

```powershell
& $dbx apps deploy factorymind-poc-dev --source-code-path /Workspace/Users/balramc@apac.corpdir.net/factorymind_dev --timeout 20m --profile cs
```

---

## Checking Deployment Status

```powershell
& $dbx apps get factorymind-poc-dev --profile cs
```

## Viewing Logs

Check deployment logs in the Databricks Apps UI or via CLI.

---

## App URLs

| Target | URL |
|--------|-----|
| Production | `https://factorymindv3-6135308606575268.8.azure.databricksapps.com` |
| Dev/POC | Check `& $dbx apps get factorymind-poc-dev --profile cs` for the URL |

---

## app.yaml Configuration

```yaml
command:
  - "bash"
  - "-c"
  - "npm install --omit=dev && node dist/index.cjs"

env:
  # ─── Server ───────────────────────────────────────────
  - name: PORT
    value: "8000"
  - name: NODE_ENV
    value: "production"

  # ─── Copilot — Azure OpenAI (primary endpoint) ───────
  - name: AZURE_OPENAI_ENDPOINT
    value: "https://your-resource.cognitiveservices.azure.com"
  - name: AZURE_OPENAI_API_KEY
    value: "your-copilot-api-key"
  - name: AZURE_OPENAI_DEPLOYMENT
    value: "gpt-4.1"
  - name: AZURE_OPENAI_API_VERSION
    value: "2024-12-01-preview"
  - name: LLM_PROVIDER
    value: "azure_openai"

  # ─── Deep Agent — Azure OpenAI (reasoning endpoint) ──
  - name: DEEP_AZURE_OPENAI_ENDPOINT
    value: "https://your-reasoning-resource.openai.azure.com"
  - name: DEEP_AZURE_OPENAI_API_KEY
    value: "your-deep-agent-api-key"
  - name: DEEP_AGENT_MODEL
    value: "gpt-5.4"
  - name: DEEP_SUBAGENT_MODEL
    value: "gpt-5.4"
  - name: DEEP_SUMMARIZER_MODEL
    value: "gpt-5.4"

  # ─── Data Schema ──────────────────────────────────────
  - name: AGENT_DATA_SCHEMA
    value: "factorymind_hall46"
```

### Env var notes

- Use `AZURE_OPENAI_*` prefix, NOT `AI_INTEGRATIONS_OPENAI_*` (Replit-only). Wrong prefix causes 404 errors.
- The `DEEP_*` vars configure a **separate Azure OpenAI endpoint** for reasoning models (gpt-5.x). If unset, the Deep Agent falls back to the Copilot endpoint with `gpt-4.1` — which has no reasoning capability.
- `LLM_PROVIDER=azure_openai` ensures Azure detection even without auto-detection env vars.

Database variables (`PGHOST`, `PGDATABASE`, `PGPORT`, `PGUSER`, `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET`) are **auto-injected** by the Databricks Apps resource binding — do NOT set them manually in `app.yaml`.

---

## When to Rebuild

| Change | Rebuild needed? | Sync needed? | Deploy needed? |
|--------|----------------|--------------|----------------|
| Source code (`.ts` files, React components) | Yes (`npm run build`) | Yes | Yes |
| `app.yaml` env vars only | No | Yes | **Yes** (sync alone does NOT update env vars) |
| `server/data/fault-codes.json` | No | Yes | Yes |
| `package.json` dependencies | No (Databricks runs `npm install`) | Yes | Yes |

---

## Troubleshooting

### "sh: 1: tsx: not found" (exit status 127)

Databricks auto-runs `npm run build`, but `tsx` is a dev dependency not installed in production. Fix: use the build script guard from Step 1 above.

### "Cannot find module dist/index.cjs"

The `dist/` folder wasn't synced. Either:
- `dist` is in `.gitignore` (remove it before syncing)
- You forgot to run `npm run build` before syncing

### "FATAL: Missing required environment variables: AI_INTEGRATIONS_OPENAI_*"

Your `app.yaml` uses the wrong env var prefix. Use `AZURE_OPENAI_ENDPOINT` and `AZURE_OPENAI_API_KEY`, NOT `AI_INTEGRATIONS_OPENAI_BASE_URL`.

### "404 Resource not found" (MODEL_NOT_FOUND)

The `AZURE_OPENAI_DEPLOYMENT` value in `app.yaml` doesn't match an actual deployment in your Azure OpenAI resource. Check Azure Portal > your OpenAI resource > Model Deployments for the exact name.

### "empty password returned by client"

The OAuth token is not being passed to the database connection. Verify `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, and `DATABRICKS_CLIENT_SECRET` are auto-injected by checking deployment logs.

### "permission denied for sequence"

Run the permissions SQL from `DATABRICKS_PERMISSIONS.md` — specifically the GRANT USAGE on sequences.

### "relation public.checkpoints does not exist"

Create the checkpoint tables manually using the SQL in `DATABRICKS_PERMISSIONS.md`.

### "permission denied for schema public"

Grant CREATE on schema: `GRANT CREATE ON SCHEMA public TO "<service-principal-id>";`

### "must be owner of table checkpoint_blobs"

This means `PostgresSaver.setup()` is trying to ALTER tables the service principal doesn't own. The app now skips `setup()` when the checkpoint tables already exist, so this error should not occur. If it does, verify that all 3 tables (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`) exist in the database.

### DEEP_ env vars show UNSET at runtime

**Symptom**: Logs show `ENV CHECK: DEEP_AZURE_OPENAI_ENDPOINT=UNSET` and model falls back to `gpt-4.1`.

**Cause**: `app.yaml` is in `.gitignore`, so `databricks sync` never uploads it. The workspace uses a stale `app.yaml` without the `DEEP_*` vars.

**Fix**: Remove or comment out `app.yaml` from `.gitignore`, re-sync, and re-deploy.

### No reasoning trace in Deep Agent

**Symptom**: Deep Analysis works but no reasoning bubbles appear in the investigation timeline.

**Cause**: The model is `gpt-4.1` (not a reasoning model). Only `gpt-5.x` and `o*` models emit reasoning tokens. Check deployment logs for `Azure v1 model created` (correct) vs `Azure deployment model created` (wrong — using fallback endpoint).

**Fix**: Ensure `DEEP_AZURE_OPENAI_ENDPOINT`, `DEEP_AZURE_OPENAI_API_KEY`, and `DEEP_AGENT_MODEL=gpt-5.4` are in `app.yaml` and deployed.

### Streaming frozen on 2nd+ question

**Symptom**: First question streams fine, subsequent questions show no progress until the final answer.

**Cause**: WebSocket `onclose` race condition. The Databricks reverse proxy adds latency to the close handshake, causing the old WebSocket's `onclose` to fire after the new WebSocket has started streaming, resetting `isStreaming` to `false`.

**Fix**: Applied in `client/src/lib/deep-agent-context.tsx` — guard `onclose`/`onerror` handlers with `if (wsRef.current !== ws) return;`.

### Build errors about `pool` import

All imports should use `getPool()` instead of `pool`. The static `pool` export no longer exists.
