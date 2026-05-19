# Agent Platform — Setup Guide

## Prerequisites

- Node.js 18+ 
- PostgreSQL 14+
- OpenAI API key or Azure OpenAI credentials

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/Krishanu-das-05/agent-platform.git
cd agent-platform

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env with your credentials (see Environment Variables below)

# 4. Initialize the database
npm run db:push

# 5. Start the development server
npm run dev
```

The app will be available at `http://localhost:5000`.

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | Yes* | — | OpenAI-compatible API base URL |
| `AI_INTEGRATIONS_OPENAI_API_KEY` | Yes* | — | OpenAI API key |
| `AZURE_OPENAI_ENDPOINT` | Yes** | — | Azure OpenAI endpoint |
| `AZURE_OPENAI_API_KEY` | Yes** | — | Azure OpenAI API key |
| `AZURE_OPENAI_DEPLOYMENT` | No | `gpt-4` | Azure model deployment name |
| `AZURE_OPENAI_API_VERSION` | No | `2025-04-01-preview` | Azure API version |
| `PORT` | No | `5000` | Server port |
| `ACTIVE_DOMAIN` | No | `example` | Active domain configuration |
| `AGENT_DATA_SCHEMA` | No | `public` | PostgreSQL schema for agent data |
| `NERVE_SYSTEM_ENABLED` | No | `true` | Enable background trigger engine |
| `INSIGHT_VAULT_ENABLED` | No | `true` | Enable memory/insight system |
| `AUTH_PROVIDER` | No | `none` | Auth provider: `proxy`, `custom`, or `none` |

\* Required when using OpenAI provider  
\** Required when using Azure OpenAI provider (auto-detected from AZURE_OPENAI_ENDPOINT)

## Database Setup

The platform uses PostgreSQL. Create a database and set the connection string:

```bash
createdb agentplatform
# Then set DATABASE_URL=postgresql://user:password@localhost:5432/agentplatform
```

Tables are created automatically on first startup via `npm run db:push`.

## Production Build

```bash
npm run build
npm run start
```

## Authentication

The platform supports three auth modes:

1. **`none`** (default for local dev) — Uses `x-user-id` header from client
2. **`proxy`** — Reads `X-Forwarded-Email` / `X-Forwarded-User` headers from a reverse proxy
3. **`custom`** — Reads configurable headers (set `AUTH_HEADER_EMAIL`, `AUTH_HEADER_USER`)

Set `AUTH_PROVIDER` in your `.env` to configure.
