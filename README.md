# Agent Platform

A production-grade multi-agent platform with governance, memory, and real-time observability. Built for autonomous data analysis across any vertical domain.

## Architecture

```
Platform Layer (domain-agnostic)
├── Runtime        — ReAct loop with confidence scoring
├── Governance     — 3-tier action control (READ/ADVISE/ACT)
├── Memory         — InsightVault + SkillRegistry
├── Nerve          — Background trigger engine
├── Connectors     — Postgres, MCP, REST, Static
├── Workflow       — Natural language → structured automation
├── Capabilities   — Registry + semantic search
├── Planner        — Adaptive execution graphs
├── Watchers       — Policy-based execution monitoring
└── Mission Control — Real-time observability

Domain Layer (pluggable)
└── DomainConfig interface defines: connectors, tools, specialists, personas, tier map
```

## Quick Start

```bash
# Clone and install
git clone https://github.com/Krishanu-das-05/agent-platform.git
cd agent-platform
npm install

# Configure environment
cp .env.example .env
# Fill in your DATABASE_URL and OPENAI_API_KEY (or Azure credentials)

# Initialize database
npm run db:push

# Start development server
npm run dev
```

The platform starts with the Example domain (system monitoring) by default. The Mission Control view shows agent activity in real-time. Chat with the system to run investigations.

## Environment Variables

See `.env.example` for all available configuration options.

Key variables:
- `DATABASE_URL` — PostgreSQL connection string
- `AI_INTEGRATIONS_OPENAI_BASE_URL` / `AI_INTEGRATIONS_OPENAI_API_KEY` — OpenAI provider
- `AZURE_OPENAI_ENDPOINT` / `AZURE_OPENAI_API_KEY` — Azure OpenAI provider
- `ACTIVE_DOMAIN` — Which domain config to load (default: `example`)

## Creating a Custom Domain

The platform separates concerns via the `DomainConfig` interface. To add your own vertical:

1. Create `server/domain/your-domain/index.ts`
2. Implement `DomainConfig` with your connectors, tools, specialists, personas
3. Set `ACTIVE_DOMAIN=your-domain` in your `.env`

See `server/domain/DOMAIN_GUIDE.md` for the full walkthrough and `server/domain/example/` for a reference implementation.

## Core Concepts

### Governance (Three-Tier Model)
- **Tier 0 (READ)** — Auto-approved. Queries, lookups, analysis.
- **Tier 1 (ADVISE)** — May require approval based on persona. Reports, recommendations.
- **Tier 2 (ACT)** — Always requires approval. Mutations, external actions.

### Memory System
- **InsightVault** — Stores high-confidence findings with embedding-based dedup and corroboration
- **SkillRegistry** — Learned procedures that can be injected into future agent prompts

### Nerve System
- Background trigger engine evaluating metric thresholds and cron schedules
- Automatically spawns investigations when conditions are met

### Connectors
Register data sources at runtime:
- `postgres` — Direct SQL against PostgreSQL
- `mcp` — Model Context Protocol servers (external tool providers)
- `rest_api` — REST endpoint integration
- `static` — In-memory data for demos/testing

## Project Structure

```
server/
├── platform/          — Core reusable infrastructure
├── agent-runtime/     — Runtime wiring + WebSocket handler
├── agents/            — Orchestrator + specialist factory
├── domain/example/    — Generic example domain
├── routes/            — Express API routes
├── auth/              — Pluggable identity resolution
├── config/            — Feature flags
└── db/                — PostgreSQL connection + schema

client/src/
├── views/             — Chat, Board, Inbox, Workflows, Skills, Capabilities, Mission Control
├── components/        — UI components (shadcn/ui)
├── hooks/             — React hooks (useAgentRuntime, etc.)
├── layouts/           — App shell + sidebar
└── lib/               — Utilities

shared/                — Types shared between client and server
```

## Tech Stack

- **Backend:** Express + TypeScript, LangChain, PostgreSQL + Drizzle ORM
- **Frontend:** React 18 + Vite, TailwindCSS + shadcn/ui, React Query
- **Realtime:** WebSocket
- **AI:** OpenAI or Azure OpenAI (configurable)

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build |
| `npm run start` | Run production build |
| `npm run test` | Run tests |
| `npm run db:push` | Push schema to database |

## License

MIT
