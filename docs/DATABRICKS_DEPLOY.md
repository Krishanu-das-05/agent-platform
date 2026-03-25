# Databricks Apps — Build, Sync & Deploy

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

### Step 3: Remove `dist` from `.gitignore`

The `dist/` folder must be synced to Databricks. Temporarily remove the `dist` line from `.gitignore` before syncing:

```powershell
# Check current .gitignore
type .gitignore

# Remove "dist" line (or comment it out)
# Then add it back after syncing
```

> **Why?** The Databricks sync command respects `.gitignore`. If `dist` is listed, the built files won't be synced and the app will crash with "Cannot find module dist/index.cjs".

### Step 4: Create workspace directory (first time only)

```powershell
& $dbx workspace mkdirs /Workspace/Users/balramc@apac.corpdir.net/factorymind_dev --profile cs
```

### Step 5: Sync to Workspace

```powershell
& $dbx sync . /Workspace/Users/balramc@apac.corpdir.net/factorymind_dev --full --exclude .git --exclude node_modules --exclude .env --exclude "*.log" --exclude attached_assets --exclude .agents --exclude .local --profile cs
```

### Step 6: Re-add `dist` to `.gitignore`

After syncing, add `dist` back to `.gitignore` to keep your git repo clean.

### Step 7: Deploy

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
  - name: PORT
    value: "8000"
  - name: NODE_ENV
    value: "production"
  - name: AZURE_OPENAI_ENDPOINT
    value: "https://your-resource.cognitiveservices.azure.com"
  - name: AZURE_OPENAI_API_KEY
    value: "your-actual-api-key"
  - name: AZURE_OPENAI_DEPLOYMENT
    value: "gpt-4.1"
  - name: AZURE_OPENAI_API_VERSION
    value: "2024-12-01-preview"
```

**Critical**: Use `AZURE_OPENAI_*` env var names, NOT `AI_INTEGRATIONS_OPENAI_*`. The `AI_INTEGRATIONS_*` prefix is Replit-only. Using the wrong prefix causes the app to detect "standard OpenAI" mode instead of "Azure OpenAI" mode, resulting in 404 errors.

Database variables (`PGHOST`, `PGDATABASE`, `PGPORT`, `PGUSER`, `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET`) are **auto-injected** by the Databricks Apps resource binding — do NOT set them manually in `app.yaml`.

---

## When to Rebuild

| Change | Rebuild needed? | Just re-sync? |
|--------|----------------|---------------|
| Source code (`.ts` files, React components) | Yes (`npm run build`) | Then sync + deploy |
| `app.yaml` env vars only | No | Sync + deploy |
| `server/data/fault-codes.json` | No | Sync + deploy |
| `package.json` dependencies | No (Databricks runs `npm install`) | Sync + deploy |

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

### Build errors about `pool` import

All imports should use `getPool()` instead of `pool`. The static `pool` export no longer exists.
