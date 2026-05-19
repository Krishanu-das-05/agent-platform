# Agent Platform — Architecture

## Runtime Pipeline

```
User Query → Agent Classifier → AgentRuntime (ReAct Loop)
                                      │
                                      ├── Reason (LLM plans next step)
                                      ├── Select Tool (from registry)
                                      ├── Governance Gate (tier check)
                                      ├── Execute Tool (via connector)
                                      ├── Observe (update scratchpad)
                                      └── Confidence Check (terminate or continue)
                                      │
                                      └── Compose Response (summary + structured blocks)
```

## Multi-Agent Orchestration

The orchestrator delegates to specialist agents when a question spans multiple domains:

1. **Orchestrator** receives the objective
2. Uses `delegate` or `delegate_parallel` tools to spawn specialists
3. Each specialist runs its own ReAct loop with restricted tools
4. Results flow back to orchestrator for synthesis
5. Delegation budget (max 2) prevents infinite loops

## Governance Gate

Every tool call passes through the governance gate before execution:

- **Tier 0 (READ)**: Auto-approved
- **Tier 1 (ADVISE)**: May auto-approve based on persona, or escalate to human inbox
- **Tier 2 (ACT)**: Always requires human approval via inbox

The gate is deterministic — no LLM involvement in safety decisions.

## Memory System

### InsightVault
- Extracts high-confidence findings after task completion
- Deduplicates via embedding similarity (threshold: 0.85)
- Corroborates repeated observations
- Promotes to skills after sufficient corroboration

### SkillRegistry
- Seeded from markdown files in domain skills directory
- Promoted from corroborated insights
- Injected into agent prompts via ContextInjector

## Nerve System

Background trigger engine with two evaluation types:

- **Threshold triggers**: Run a metric query every 5 minutes, fire if condition met
- **Schedule triggers**: Evaluate cron expressions every minute

When a trigger fires:
1. Creates a notification
2. Spawns an investigation via `runTask()`
3. Logs the fire event with metric value

## Capability System

All available capabilities (tools, agents, workflows, MCP servers) are registered with embeddings. When planning, the runtime searches capabilities by semantic similarity to the objective.

## Execution Watchers

Policy-based observers that monitor execution graphs:
- Loop detection
- Timeout enforcement  
- Confidence stall detection
- Resource usage limits

## WebSocket Protocol

Client connects to `/api/agent/ws` and sends:
```json
{ "type": "start_task", "threadId": "...", "objective": "...", "taskType": "conversational_query" }
```

Server streams events:
- `task_accepted` — Task ID assigned
- `runtime_event` — Reasoning, tool execution, observations
- `task_complete` — Final result with summary and blocks
- `task_error` — Error message
