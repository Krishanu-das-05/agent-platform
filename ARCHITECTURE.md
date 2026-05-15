# Architecture

Technical deep-dive for engineers working on or evaluating the FactoryMind platform internals.

## The Agent Runtime

**Location:** `server/agent-runtime/`

The runtime implements a ReAct (Reason → Act → Observe) loop. Each iteration:

1. **Reason** — The LLM sees the objective, conversation history, scratchpad, and available tools. It decides whether to call a tool or produce a final answer.
2. **Act** — If a tool call is emitted, the runtime routes it through the governance gate (tier check, approval if needed), then executes it via the domain's tool definitions.
3. **Observe** — Tool results flow back into the scratchpad. The runtime updates its confidence score.
4. **Terminate** — The loop ends when confidence exceeds the threshold, max iterations are reached, or the agent produces a final answer.

### Confidence scoring

After each observation, the runtime evaluates whether the collected evidence is sufficient. Confidence is a 0–1 float derived from: number of data points collected, consistency of observations, and whether the agent's reasoning has converged. This prevents both premature answers (low confidence, keep investigating) and runaway loops (high iterations with no convergence → forced termination with partial results).

### Scratchpad vs message history

The scratchpad is a structured working memory that persists across iterations within a single task. It stores intermediate findings, hypotheses, and data references. Message history is the raw LLM conversation. The separation matters because:

- Scratchpad compresses — raw SQL results become summaries, reducing token usage on later iterations.
- Scratchpad is queryable — the agent can reference earlier findings by key.
- Message history is for the LLM; scratchpad is for the runtime's state machine.

### Specialist delegation

The orchestrator agent routes objectives to specialist agents based on the domain's `agentClassifier` function. A manufacturing domain might route "screw torque" questions to a quality specialist and "OEE" questions to a production analyst. Each specialist has its own system prompt, allowed tools, and iteration limits defined in `specialistConfigs`.

### Hook system

Tool enforcement uses typed hooks, not prompt instructions. The governance gate intercepts every tool call and checks:
- Is this tool allowed for this specialist? (from `SpecialistConfig.allowedTools`)
- What tier is it? (from `TierMapEntry[]`)
- Does the user's persona auto-approve this tier?
- If not, create a pending approval and pause the task.

An agent cannot bypass these checks by being clever in its reasoning. The gate is a function call in the execution path, not a suggestion in the system prompt.

## The Governance System

**Location:** `server/platform/governance/`

### Three tiers

| Tier | Label | Behavior |
|------|-------|----------|
| 0 | READ | Always allowed. SELECT queries, lookups, calculations. |
| 1 | ADVISE | Auto-approved for personas with `tier1AutoApprove: true`. Generates recommendations, creates reports. |
| 2 | ACT | Always requires human approval. Modifies state, sends notifications, triggers external actions. |

Tier assignment lives in the domain's `tierMap` array — each tool name maps to a tier. The platform never hardcodes tier assignments.

### Audit ledger

Every tool execution writes to `audit_ledger` — an append-only table. Each entry records: tool name, input, output, agent ID, task ID, user ID, tier, outcome, and timestamp. A database trigger prevents UPDATE and DELETE on this table.

The ledger serves two purposes:
1. **Compliance** — Answer "what did the agent do and why?" for any task.
2. **Learning** — The memory system can query the ledger to understand which tool patterns led to good outcomes.

### Persona-based auto-approve

Each persona config has a `tier1AutoApprove` boolean. A `sales_director` might auto-approve tier 1 actions (generating reports), while an `account_executive` might require explicit approval. This lets organizations express their trust hierarchy in config rather than code.

### Approval flow

When a tier 2 action is requested:
1. The governance gate creates a `pending_approvals` row with full context (tool call, agent reasoning, rollback plan, estimated impact).
2. The agent task pauses.
3. A notification fires to the inbox.
4. A human approves or rejects via the UI.
5. On approval, the task resumes from where it paused. On rejection, the agent receives the rejection reason and can choose an alternative approach.

## The Nerve System

**Location:** `server/platform/nerve/trigger-engine.ts`

The nerve system is the autonomous monitoring layer. It evaluates triggers on a schedule and fires workflows when conditions are met.

### Threshold triggers

A threshold trigger has a `metricQuery` (SQL that returns a single numeric value), an operator (`lt`, `gt`, `eq`), and a threshold. Every 5 minutes, the engine runs each active threshold trigger's query and evaluates the condition.

Example: "Fire when OEE drops below 70%" → `SELECT avg(oee) FROM kpi_shift_indicators WHERE shift_date = CURRENT_DATE` with operator `lt` and threshold `70`.

### Schedule triggers

A schedule trigger has a cron expression. Every minute, the engine checks whether any schedule trigger should have fired since its last evaluation. Uses `cron-parser` to determine the next fire time.

### Cooldown logic

After a trigger fires, it cannot fire again until `cooldown_minutes` has elapsed. This prevents alert storms — a metric hovering near a threshold won't create dozens of investigations. The cooldown is per-trigger, tracked via `last_fired_at` on the trigger definition row.

### Trigger → Workflow → Agent task

When a trigger fires:
1. Insert a `trigger_fire_log` entry with status `'firing'`.
2. Call the `workflowRunner` with the trigger's objective and metric context.
3. The workflow runner creates a `workflow_runs` entry and spawns an agent task via `runTask()`.
4. The agent investigates autonomously using domain tools.
5. On completion, the workflow run status updates and notifications fire.

### Fire-and-forget notifications

Notification delivery after trigger fires and workflow completions uses `void notifier.notify(...)` — no await. The caller (nerve engine or workflow runner) never blocks on notification delivery. If the webhook fails or the database write errors, the notification logs a warning and the primary flow continues unaffected.

## The Memory System

**Location:** `server/platform/memory/`

### Four memory layers

| Layer | Scope | Implementation |
|-------|-------|---------------|
| Working | Single iteration | Scratchpad within agent runtime |
| Session | Single task | Message history + accumulated findings |
| Domain | Skills library | Markdown files in `domain/<name>/skills/` |
| Institutional | Cross-task patterns | `insight_vault` table with embeddings |

### Insight extraction

After a task completes with high-confidence findings, the `InsightVault.extractAndStore()` method:
1. Filters findings by confidence threshold (>= 0.7).
2. Generates embeddings for each finding via the embedding service.
3. Checks for existing duplicates using cosine similarity.
4. If a match exists (similarity >= 0.85): increment corroboration count.
5. If no match: insert a new insight with `evidence_strength: 'weak'`.

### Deduplication

The vault uses cosine similarity with a 0.85 threshold. When a new finding matches an existing insight, it corroborates rather than duplicates. The corroboration count tracks how many independent investigations reached the same conclusion. This turns weak signals into strong institutional knowledge.

### Insight → Skill promotion

An insight becomes a skill candidate when it meets both:
- `corroboration_count >= 3` (multiple independent confirmations)
- `evidence_strength` has been upgraded (pending human verification)

Promotion converts the insight's content into a markdown skill file that the agent can reference in future investigations. This closes the learning loop: agents observe patterns → insights accumulate → validated insights become reusable knowledge → future agents reference that knowledge.

## The Connector Registry

**Location:** `server/platform/connectors/`

### Why this abstraction exists

The platform must be data-source agnostic. A manufacturing domain connects to Postgres. A sales demo uses static in-memory data. A future domain might call an MCP server or REST API. The connector registry provides a single `execute(query)` interface that routes to the correct implementation based on `connectorId`.

Without this layer, every tool would need to know whether it's talking to Postgres, an MCP server, or a JSON file. The registry decouples "what data do I need?" from "how do I get it?"

### Defense-in-depth SQL validation

For Postgres connectors, SQL is validated at two layers:

1. **Tool layer** (domain tools) — The tool's `execute` function constructs or validates SQL before passing it to the connector. Domain-specific rules apply here (e.g., "only query these tables").
2. **Connector layer** (`postgres.connector.ts`) — Validates that the query is SELECT-only, checks against `allowedTables`, and enforces `maxRows`. This catches anything the tool layer missed.

Both layers must pass. If a tool accidentally constructs a DELETE statement, the connector rejects it regardless of what the tool intended.

### MCP connector

The MCP connector implements JSON-RPC 2.0 over HTTP. For each query:
1. Build a `tools/call` request with the tool name and arguments.
2. POST to the MCP server's URL with optional Bearer auth.
3. Parse the response's `content` array — extract text parts, attempt JSON parse.
4. Return as `ConnectorResult` with standard fields.

The special query `__list_tools__` sends a `tools/list` request instead, returning the server's available tools as rows.

## The Workflow Engine

**Location:** `server/platform/workflow/`

### Natural language → compiled definition

Users describe workflows in plain English: "Every morning at 8am, check if OEE dropped below 75% overnight and tell the shift lead why."

The `WorkflowCompiler` converts this to a structured definition:
```json
{
  "name": "Morning OEE Check",
  "trigger_type": "schedule",
  "trigger_config": { "cron_expression": "0 8 * * *", "timezone": "Europe/Berlin" },
  "goal_template": "OEE dropped to {{metric_value}}% overnight. Identify which loss category drove the drop...",
  "notify_personas": ["shift_lead"],
  "is_active": true
}
```

### Self-healing compilation

The compiler uses a two-attempt strategy:
1. Send the natural language to the LLM with a domain-aware system prompt (available connectors, personas, entity types).
2. Validate the response with `WorkflowValidator` (checks trigger config fields, cron syntax, goal template length).
3. If validation fails: retry with the validation errors appended to the prompt. The LLM sees exactly what was wrong and fixes it.
4. If the retry also fails: return the best-effort result with a low confidence score and validation warnings.

Confidence scores: 0.85 (first attempt valid), 0.7 (second attempt valid), 0.3 (invalid but parseable), 0.1 (unparseable).

### Compiled workflows as nerve triggers

Once a user saves a compiled workflow, it can be activated. Active workflows with `trigger_type: "threshold"` or `"schedule"` register themselves as trigger definitions in the nerve system. The nerve engine then monitors and fires them autonomously. Manual workflows only run when a user clicks "Run Now" in the UI.

## Multi-Domain Design

**Location:** `server/platform/types/domain-config.ts`

### DomainConfig as the seam

The `DomainConfig` interface is the single contract between platform and domain. It specifies:
- What data is available (connectors)
- What actions agents can take (tool definitions with execute functions)
- Who the agents are (specialist configs)
- Who the users are (persona configs)
- What's safe (tier map)
- How to route objectives (agent classifier)

The platform consumes this interface. It never reaches past it to import domain files directly.

### Why dependency injection matters here

Consider the alternative: the runtime imports `factoryMindConfig` directly. Now adding a second domain requires either:
- Conditional imports scattered through the platform (fragile, couples platform to domains)
- A registry pattern anyway (which is what DomainConfig already is)

By injecting the config at startup, the platform has zero knowledge of how many domains exist or what they contain. Adding a domain is a directory and a switch case — no platform code changes.

### ACTIVE_DOMAIN switching

At startup, `server/agent-runtime/index.ts` reads `process.env.ACTIVE_DOMAIN` and returns the corresponding config:

```typescript
function getActiveDomainConfig(): DomainConfig {
  const domain = process.env.ACTIVE_DOMAIN || "factorymind";
  if (domain === "sales-analytics") return salesAnalyticsConfig;
  return factoryMindConfig;
}
```

Every platform module receives its domain context from this single resolution point. The connector registry, governance tier map, persona system, and nerve engine all configure themselves from the active domain's config object.
