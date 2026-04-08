# FactoryMind — Multi-Environment Setup Guide

This guide covers setup for all three environments: **Replit**, **Local Dev (Windows)**, and **Databricks Apps**.

---

## Quick Reference

| Concern | Replit | Local Dev (Windows) | Databricks Apps |
|---------|--------|---------------------|-----------------|
| AI Provider | Standard OpenAI | Azure OpenAI | Azure OpenAI |
| Database | Replit PostgreSQL | Any PostgreSQL | Databricks Lakebase (OAuth) |
| Env Vars | Replit integrations (auto) | `.env` file | `app.yaml` + platform injection |
| Dev Command | `npm run dev` | `npm run dev` | N/A (production only) |
| Build Command | `npm run build` | `npm run build` | Built locally, synced to Databricks |
| Run Command | `npm run dev` | `npm start` | `node dist/index.cjs` |
| Port | 5000 | 5000 | 8000 |

---

## 1. Replit

### Setup

No manual setup required. Replit handles everything:

- **Database**: Provisioned automatically via Replit PostgreSQL integration
- **AI Keys**: Injected via Replit OpenAI integration (`AI_INTEGRATIONS_OPENAI_*`)
- **Packages**: Installed automatically

### Run

The "Start application" workflow runs `npm run dev`.

### Deploy

Use Replit's built-in Autoscale deployment. The deploy command is `node ./dist/index.cjs`.

---

## 2. Local Dev (Windows)

### Prerequisites

- **Node.js** 20+
- **PostgreSQL** 15+ (local or remote)
- **Azure OpenAI** resource with a deployment (e.g., `gpt-4.1`)

### Step 1: Install dependencies

```powershell
npm install
```

### Step 2: Modify package.json scripts for Windows

Windows does not support `NODE_ENV=value command` syntax. Change the `scripts` section:

**From (Replit/Linux):**
```json
"dev": "NODE_ENV=development tsx server/index.ts",
"start": "NODE_ENV=production node dist/index.cjs",
```

**To (Windows):**
```json
"dev": "set NODE_ENV=development&& tsx server/index.ts",
"start": "set NODE_ENV=production&& node dist/index.cjs",
```

> **Important**: No space before `&&`. A space would set `NODE_ENV` to `"development "` (with trailing space).

### Step 3: Configure environment variables

Create a `.env` file in the project root:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/factorymind

AZURE_OPENAI_ENDPOINT=https://your-resource.cognitiveservices.azure.com
AZURE_OPENAI_API_KEY=your-api-key-here
AZURE_OPENAI_DEPLOYMENT=gpt-4.1
AZURE_OPENAI_API_VERSION=2024-12-01-preview
```

**Rules for `.env` values:**
- **No trailing slash** on `AZURE_OPENAI_ENDPOINT` (the code strips them, but best to avoid)
- **No quotes** around values
- **No trailing spaces** (the code `.trim()`s values, but be careful)
- Use `AZURE_OPENAI_*` prefix (NOT `AI_INTEGRATIONS_OPENAI_*` — that's Replit-only)

### Step 4: Set up the database

```powershell
npm run db:push
```

Then import data (if you have CSV files):

```powershell
npx tsx server/db/import-csv.ts
npx tsx server/db/import-screw-csv.ts
```

### Step 5: Run

**Development mode** (auto-reload):
```powershell
npm run dev
```

**Production mode** (from built files):
```powershell
npm run build
npm start
```

The app starts at `http://localhost:5000`.

### Troubleshooting (Windows)

**Azure OpenAI 401 Unauthorized**

Three common causes, all handled by the code but worth knowing:

1. **`\r` in env vars**: Windows `.env` files may have `\r\n` line endings. The code calls `.trim()` on all env vars to strip this.
2. **System env vars overriding `.env`**: If you have `AZURE_OPENAI_API_KEY` set as a Windows system environment variable, it could conflict. The code uses `dotenv.config({ override: true })` so `.env` values always win.
3. **Trailing slash on endpoint**: `https://host.com/` becomes `https://host.com//openai/deployments/...` (double slash). The code strips trailing slashes automatically.

**"NODE_ENV is not recognized"**

You forgot to change the `package.json` scripts to Windows syntax. See Step 2 above.

**Port 5000 already in use**

Set a different port in `.env`:
```env
PORT=3000
```

---

## 3. Databricks Apps

See [DATABRICKS_DEPLOY.md](./DATABRICKS_DEPLOY.md) for the full build/sync/deploy flow.

Key points:
- Build happens **locally** on your Windows machine, not on Databricks
- The `dist/` folder is synced to the Databricks workspace
- `app.yaml` env vars must use `AZURE_OPENAI_*` prefix (not `AI_INTEGRATIONS_OPENAI_*`)
- Database credentials are auto-injected by the Databricks platform
- OAuth token refresh happens automatically every 45 minutes

---

## Environment Detection (How the Code Decides)

The app auto-detects its environment at startup. No config flag needed.

| Detection | How | Result |
|-----------|-----|--------|
| **Databricks** | `DATABRICKS_HOST` env var exists | Uses OAuth token auth for database |
| **Azure OpenAI** | `AZURE_OPENAI_ENDPOINT` or `LLM_PROVIDER=azure_openai` | Creates `AzureChatOpenAI` for Copilot |
| **Deep Agent v1** | `DEEP_AZURE_OPENAI_ENDPOINT` + `DEEP_AZURE_OPENAI_API_KEY` set | Creates `ChatOpenAI` with v1 baseURL for Deep Agent (gpt-5.x with reasoning) |
| **Deep Agent fallback** | `DEEP_*` vars unset | Deep Agent uses `AZURE_OPENAI_DEPLOYMENT` (typically gpt-4.1, no reasoning) |
| **Standard OpenAI** | No `AZURE_OPENAI_ENDPOINT` | Creates `ChatOpenAI` with `AI_INTEGRATIONS_OPENAI_*` |
| **Auth provider** | `DATABRICKS_HOST` → `databricks`, `WEBSITE_SITE_NAME` → `custom`, else `none` | Controls user identity resolution and thread ownership |

### Startup Config Log

On startup, the server prints a configuration summary:

```
┌─── FactoryMind Configuration ───
│ Environment : development
│ Port        : 5000
│ Database    : configured
│ AI Provider : azure
│ Azure Endpt : https://your-resource.cognitiveservices.azure.com/...
│ Azure Key   : abcd****xy (32 chars)
│ Deployment  : gpt-4.1
│ API Version : 2024-12-01-preview
│ Status      : All required variables set
└──────────────────────────────────
```

If anything is wrong, this log tells you exactly what's missing or misconfigured.

---

## Environment Variables Reference

### Replit (auto-configured via integrations)

| Variable | Source |
|----------|--------|
| `DATABASE_URL` | Replit PostgreSQL integration |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | Replit OpenAI integration |
| `AI_INTEGRATIONS_OPENAI_API_KEY` | Replit OpenAI integration |

### Local Dev (`.env` file)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `AZURE_OPENAI_ENDPOINT` | Yes | — | Azure OpenAI resource URL (Copilot endpoint) |
| `AZURE_OPENAI_API_KEY` | Yes | — | Azure OpenAI API key |
| `AZURE_OPENAI_DEPLOYMENT` | No | `gpt-4.1` | Azure deployment name |
| `AZURE_OPENAI_API_VERSION` | No | `2024-12-01-preview` | Azure API version |
| `LLM_PROVIDER` | No | auto-detected | Force `azure_openai` or `openai` |
| `DEEP_AZURE_OPENAI_ENDPOINT` | No | — | Separate Azure endpoint for Deep Agent reasoning models |
| `DEEP_AZURE_OPENAI_API_KEY` | No | — | API key for the Deep Agent endpoint |
| `DEEP_AGENT_MODEL` | No | `gpt-5.2` | Deep Agent supervisor model |
| `DEEP_SUBAGENT_MODEL` | No | `gpt-5.2` | Deep Agent subagent model |
| `DEEP_SUMMARIZER_MODEL` | No | `gpt-4.1-mini` | Deep Agent summarizer model |
| `AGENT_DATA_SCHEMA` | No | `factorymind_hall46` | PostgreSQL schema for agent data queries |
| `PORT` | No | `5000` | Server port |
| `NODE_ENV` | No | `development` | Environment mode |

> **Note**: If `DEEP_AZURE_OPENAI_ENDPOINT` is set, the Deep Agent uses it as a ChatOpenAI v1 endpoint with the model name from `DEEP_AGENT_MODEL`. If unset, it falls back to the `AZURE_OPENAI_*` endpoint with `AZURE_OPENAI_DEPLOYMENT` — which is typically `gpt-4.1` (no reasoning).

### Databricks Apps (`app.yaml` + auto-injected)

**Set in `app.yaml`:**

| Variable | Value |
|----------|-------|
| `PORT` | `8000` |
| `NODE_ENV` | `production` |
| `AZURE_OPENAI_ENDPOINT` | Your Copilot Azure endpoint |
| `AZURE_OPENAI_API_KEY` | Your Copilot API key |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-4.1` |
| `AZURE_OPENAI_API_VERSION` | `2024-12-01-preview` |
| `LLM_PROVIDER` | `azure_openai` |
| `DEEP_AZURE_OPENAI_ENDPOINT` | Your Deep Agent Azure endpoint (reasoning models) |
| `DEEP_AZURE_OPENAI_API_KEY` | Your Deep Agent API key |
| `DEEP_AGENT_MODEL` | `gpt-5.4` |
| `DEEP_SUBAGENT_MODEL` | `gpt-5.4` |
| `DEEP_SUMMARIZER_MODEL` | `gpt-5.4` |
| `AGENT_DATA_SCHEMA` | `factorymind_hall46` |

> **Important**: `app.yaml` must NOT be in `.gitignore` or `databricks sync` will skip it. See [DATABRICKS_DEPLOY.md](./DATABRICKS_DEPLOY.md#step-3-verify-gitignore-exclusions).

**Auto-injected by Databricks (do NOT set manually):**

| Variable | Description |
|----------|-------------|
| `DATABRICKS_HOST` | Databricks workspace hostname |
| `DATABRICKS_CLIENT_ID` | Service principal client ID |
| `DATABRICKS_CLIENT_SECRET` | Service principal secret |
| `PGHOST` | Lakebase PostgreSQL host |
| `PGDATABASE` | Database name |
| `PGPORT` | Database port |
| `PGUSER` | Database user |

---

## package.json Scripts — Per-Environment Differences

The `scripts` section in `package.json` needs minor adjustments depending on the environment:

### Replit (default — no changes needed)
```json
"dev": "NODE_ENV=development tsx server/index.ts",
"build": "tsx script/build.ts",
"start": "NODE_ENV=production node dist/index.cjs"
```

### Windows Local Dev
```json
"dev": "set NODE_ENV=development&& tsx server/index.ts",
"build": "tsx script/build.ts",
"start": "set NODE_ENV=production&& node dist/index.cjs"
```

### Databricks Apps (build guard for tsx)

Databricks Apps auto-runs `npm run build` during deployment, but `tsx` isn't available (production install). The build script must gracefully skip when `tsx` is missing:

```json
"build": "node --input-type=commonjs -e \"try{require('child_process').execSync('tsx script/build.ts',{stdio:'inherit'})}catch(e){if(e.status===127)process.exit(0);process.exit(e.status||1)}\"",
```

This runs the build normally when `tsx` is available, and exits cleanly (code 0) when it's not — so the pre-built `dist/` from your local machine is used as-is.

> **Note**: You can keep the Replit-style build script on Replit. Only change it on the copy you deploy to Databricks.
