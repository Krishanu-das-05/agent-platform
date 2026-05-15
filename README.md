# FactoryMind Platform

An AI agent platform that turns domain data into autonomous analysts. You define a domain (data sources, tools, personas, safety tiers) and the platform runs multi-agent investigations, enforces governance, learns from its own findings, and delivers results through a real-time UI. Built for enterprise settings where agents must be auditable, constrained, and domain-aware — not just capable.

## What Makes This Different

- **Safety lives in code, not prompts.** SQL guards, tier gates, and tool restrictions are enforced by typed hooks at the connector and governance layer. An agent cannot reason its way around a readonly constraint or skip an approval step.

- **Domain config is injected at startup.** Swap one environment variable to run the same platform on manufacturing data, sales analytics, or any other vertical. The platform layer never imports domain-specific code directly.

- **Agents build institutional memory.** The insight vault extracts patterns from completed investigations, deduplicates via embedding similarity, and promotes validated insights into reusable skills. The system gets better at its domain over time.

- **Every action is auditable.** The governance system classifies tools into tiers (read/advise/act), logs every tool call to an append-only ledger, and gates destructive actions behind human approval with full context.

## Architecture

```
┌─────────────────────────────────────────┐
│            DOMAIN LAYER                 │
│  (data sources, tools, skills,          │
│   personas — swappable per deploy)      │
├─────────────────────────────────────────┤
│           PLATFORM LAYER                │
│  (runtime, workflow engine,             │
│   memory, governance, nerve system)     │
├─────────────────────────────────────────┤
│        INFRASTRUCTURE LAYER             │
│  (PostgreSQL, LLM provider, WebSocket)  │
└─────────────────────────────────────────┘
```

**Domain Layer** defines what the agents know about: which tables to query, what tools exist, who the users are, and what safety tier each action falls into. Domains are self-contained directories that export a single `DomainConfig` object.

**Platform Layer** provides the machinery that makes agents work: the ReAct runtime, governance gates, nerve system (triggers + workflows), memory (insight vault + skills), and the connector registry. It consumes a `DomainConfig` at startup and never references domain internals.

**Infrastructure Layer** handles persistence (PostgreSQL with Drizzle ORM), AI model calls (OpenAI/Azure with fallback chains), and real-time transport (WebSocket for mission control and agent streaming).

## Platform Modules

| Module | Path | What it does |
|--------|------|-------------|
| Runtime | `server/agent-runtime/` | ReAct agent loop with confidence scoring, specialist delegation, and scratchpad |
| Governance | `server/platform/governance/` | Tier classification, audit ledger, approval gates, persona-based auto-approve |
| Nerve System | `server/platform/nerve/` | Threshold and schedule triggers that fire workflow runs autonomously |
| Memory | `server/platform/memory/` | Insight extraction, embedding-based dedup, skill promotion pipeline |
| Connectors | `server/platform/connectors/` | Registry routing queries to Postgres, MCP, REST, or static data sources |
| Workflow Engine | `server/platform/workflow/` | Natural language compilation to structured definitions with self-healing validation |

## Quick Start

Prerequisites: Node.js 18+, PostgreSQL 14+, an OpenAI or Azure OpenAI API key.

```bash
# Clone and install
git clone <repo-url> && cd factory-mind
npm install

# Configure environment
cp .env.example .env
# Edit .env: set DATABASE_URL and OPENAI_API_KEY (or Azure equivalent)

# Push database schema
npm run db:push

# Start development server
npm run dev
```

Open http://localhost:5000.

The platform starts with the FactoryMind domain (manufacturing analytics) by default. The Mission Control view shows agent activity in real-time. Chat with the system to run investigations.

## Switching Domains

Change one environment variable in `.env`:

```bash
# From manufacturing...
ACTIVE_DOMAIN=factorymind

# ...to sales analytics
ACTIVE_DOMAIN=sales-analytics
```

Restart the server. Everything changes: available tools, agent specialists, user personas, connector data sources, and skill libraries. The platform layer, UI, governance system, and nerve engine remain identical.

## Adding a New Domain

1. Create the directory: `server/domain/<your-domain>/`

2. Create `index.ts` exporting a `DomainConfig` object:
   ```typescript
   import type { DomainConfig } from "../../platform/types/domain-config";
   export const myDomainConfig: DomainConfig = { ... };
   ```

3. Define your connectors (Postgres, MCP, static, or REST). See `server/domain/sales-analytics/index.ts` for a complete static data example.

4. Define tools with `execute` functions, input schemas, and tier assignments.

5. Register the domain in `server/agent-runtime/index.ts`:
   ```typescript
   import { myDomainConfig } from "../domain/my-domain/index";
   // Add to getActiveDomainConfig() switch
   ```

6. Set `ACTIVE_DOMAIN=my-domain` in `.env` and restart.

See `server/domain/DOMAIN_GUIDE.md` for a detailed walkthrough.

## Adding a Connector

### Postgres

```typescript
// server/domain/your-domain/data-sources.ts
import type { ConnectorDefinition } from "../../platform/connectors/types";

export const DB_CONNECTOR: ConnectorDefinition = {
  id: 'my_db',
  type: 'postgres',
  name: 'My Database',
  description: 'Production data',
  config: {
    type: 'postgres',
    queryFn: async (sql, params) => { /* your query function */ },
    allowedTables: ['users', 'orders'],
    maxRows: 1000,
  },
};
```

### MCP (Model Context Protocol)

```typescript
// See server/domain/factorymind/mcp-example.ts
import type { ConnectorDefinition } from "../../platform/connectors/types";

export const GITHUB_MCP: ConnectorDefinition = {
  id: 'github_mcp',
  type: 'mcp',
  name: 'GitHub Issues',
  description: 'Access GitHub issues and PRs via MCP',
  config: {
    type: 'mcp',
    serverUrl: 'http://localhost:3001',
    serverName: 'github-mcp',
    toolNames: ['list_issues', 'get_issue', 'create_issue'],
    apiKey: process.env.GITHUB_MCP_API_KEY,
  },
};
```

### Static (for demos and tests)

```typescript
// See server/domain/sales-analytics/index.ts
import type { ConnectorDefinition } from "../../platform/connectors/types";

export const DEMO_CONNECTOR: ConnectorDefinition = {
  id: 'demo_db',
  type: 'static',
  name: 'Demo Data',
  description: 'In-memory dataset for testing',
  config: {
    type: 'static',
    data: {
      users: [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }],
      metrics: [{ month: '2025-01', value: 42 }],
    },
  },
};
```

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Runtime | Node.js + TypeScript | Type safety across the full stack, shared types between client and server |
| AI | LangChain + OpenAI/Azure | Model-agnostic with fallback chains; works with GPT-4.1, o3, and custom deployments |
| Database | PostgreSQL + Drizzle ORM | JSONB for flexible schemas, append-only audit ledger, pgvector-ready for embeddings |
| Client | React + Vite + TailwindCSS | Fast HMR in development, shadcn/ui components, real-time WebSocket updates |
| Transport | Express + WebSocket (ws) | REST for CRUD, WebSocket for streaming agent output and mission control events |
| Testing | Vitest | Fast, TypeScript-native, compatible with the module system |
