# Architectural Decisions

This document records major technical decisions for the Agent Platform, providing context for developers.

## Decision Log

### 1. DomainConfig as the Platform/Domain Seam

The platform is fully domain-agnostic. All domain-specific behavior (tools, specialists, personas, governance tiers) is defined via a single `DomainConfig` interface. This enables the same platform to serve manufacturing, sales, support, or any other vertical without code changes.

### 2. Three-Tier Governance Model

Actions are classified into tiers: READ (0), ADVISE (1), ACT (2). The governance gate is deterministic — no LLM in the loop for safety decisions. Tier classification is based on the tool name and input, not on the agent's stated intent.

### 3. ReAct Loop with Confidence Scoring

Rather than a fixed number of iterations, the runtime uses a confidence heuristic to decide when to stop. This prevents both premature answers and runaway loops. The scratchpad tracks dead ends to avoid repeat failures.

### 4. Connector Registry Pattern

Data access is abstracted behind connectors (postgres, MCP, REST, static). This means domain tools don't need to know whether their backend is a database, an MCP server, or a REST API. New data sources can be registered at runtime.

### 5. Memory as a Separate Concern

The InsightVault and SkillRegistry are platform-level features, not domain features. Any domain benefits from automatic insight extraction, deduplication, and skill learning without implementing anything.

### 6. Nerve System for Autonomous Operation

The trigger engine runs independently of user interactions. It evaluates metric thresholds and cron schedules, spawning investigations when conditions are met. This enables proactive monitoring without manual intervention.

### 7. WebSocket for Real-Time Agent Communication

The agent runtime streams events (reasoning, tool calls, observations) to the client via WebSocket rather than polling. This provides immediate feedback during investigations.

### 8. Single-Package Monorepo

Client and server live in one package with shared types. This simplifies deployment and ensures type safety across the stack without the overhead of a monorepo tool.
