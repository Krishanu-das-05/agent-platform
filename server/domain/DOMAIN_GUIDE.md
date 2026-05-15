# Domain Developer Guide

## What is a Domain?

A domain is a self-contained vertical that tells the platform what data exists, what agents can do with it, and who the users are. It is a directory under `server/domain/` that exports a single `DomainConfig` object. The platform treats all domains identically — manufacturing, sales, logistics, or anything else — because it only interacts through the `DomainConfig` interface.

## The DomainConfig Interface

```typescript
// server/platform/types/domain-config.ts

export interface DomainConfig {
  // Unique identifier — matches the ACTIVE_DOMAIN env var value
  name: string;

  // @deprecated — use connectors instead
  dataSources: DataSourceConfig[];

  // Data sources the domain connects to (Postgres, MCP, REST, static)
  connectors: ConnectorDefinition[];

  // Tools available to agents — each has an execute function, tier, and allowed agents
  toolDefinitions: DomainToolDefinition[];

  // Agent specialist configurations — system prompts, allowed tools, limits
  specialistConfigs: Record<string, SpecialistConfig>;

  // User persona configurations — views, metrics, alert thresholds, auto-approve settings
  personaConfigs: Record<string, PersonaConfig>;

  // List of valid persona type strings
  validPersonas: string[];

  // Default persona assigned to new users
  defaultPersona: string;

  // Maps tool names to governance tiers (0=read, 1=advise, 2=act)
  tierMap: TierMapEntry[];

  // Routes objectives to specialist agents by keyword matching (optional)
  agentClassifier?: (objective: string) => string;

  // Path to markdown skill files for this domain (optional)
  skillsDirectory?: string;

  // Human-readable vertical name — used in workflow compiler prompts (optional)
  verticalName?: string;

  // Longer description of the vertical (optional)
  verticalDescription?: string;

  // Default time range for queries (optional)
  defaultTimeRange?: string;

  // What the primary entity is called — "Station", "Account", "Vehicle" (optional)
  entityLabel?: string;

  // Column name for entity ID in queries (optional)
  entityIdColumn?: string;
}
```

## Step-by-step: Create a New Domain

We'll create a `customer-support` domain as an example.

### Step 1: Create the directory

```
server/domain/customer-support/
├── index.ts          (main config export)
├── skills/           (optional skill markdown files)
│   └── escalation-patterns.md
```

### Step 2: Define your connector

```typescript
// server/domain/customer-support/index.ts
import type { ConnectorDefinition } from "../../platform/connectors/types";

const SUPPORT_CONNECTOR: ConnectorDefinition = {
  id: 'support_db',
  type: 'static',   // Use 'postgres' for real data
  name: 'Support Tickets Database',
  description: 'Customer tickets, SLA metrics, agent performance',
  config: {
    type: 'static',
    data: {
      tickets: [
        { id: 'T001', customer: 'Acme', priority: 'high', status: 'open', created_at: '2025-03-01' },
        { id: 'T002', customer: 'Globex', priority: 'medium', status: 'resolved', created_at: '2025-03-02' },
      ],
      sla_metrics: [
        { month: '2025-03', avg_response_min: 12, avg_resolution_hr: 4.2, breach_count: 3 },
      ],
    },
  },
};
```

### Step 3: Define tools

```typescript
import type { DomainToolDefinition, DomainToolResult } from "../../platform/types/domain-config";
import { connectorRegistry } from "../../platform/connectors/index";

const TOOL_DEFINITIONS: DomainToolDefinition[] = [
  {
    name: "query_tickets",
    description: "Query support tickets by status, priority, or customer.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Filter: open, resolved, escalated" },
        priority: { type: "string", description: "Filter: low, medium, high, critical" },
      },
      required: [],
    },
    tier: 0,  // Read-only, always allowed
    domain: "tickets",
    allowedAgents: ["ticket_analyst", "orchestrator"],
    execute: async (input) => {
      const start = Date.now();
      const result = await connectorRegistry.execute({ connectorId: 'support_db', query: 'tickets' });
      let rows = result.rows as Record<string, unknown>[];
      if (input.status) rows = rows.filter(r => r.status === input.status);
      if (input.priority) rows = rows.filter(r => r.priority === input.priority);
      return {
        success: true,
        type: "sql_result",
        data: JSON.stringify({ rows, rowCount: rows.length }),
        rowCount: rows.length,
        durationMs: Date.now() - start,
      };
    },
  },
];
```

### Step 4: Define specialists and personas

```typescript
import type { SpecialistConfig, PersonaConfig, TierMapEntry } from "../../platform/types/domain-config";

const SPECIALIST_CONFIGS: Record<string, SpecialistConfig> = {
  ticket_analyst: {
    specialization: "ticket_analyst",
    label: "Ticket Analyst",
    systemPromptPreamble: "You analyze customer support tickets and SLA metrics.",
    domainRules: "Focus on: SLA breaches, escalation patterns, repeat issues by customer.",
    allowedTools: ["query_tickets"],
    maxIterations: 6,
    timeoutMs: 60_000,
  },
};

const PERSONA_CONFIGS: Record<string, PersonaConfig> = {
  support_manager: {
    type: "support_manager",
    label: "Support Manager",
    defaultView: "insights",
    defaultTimeRange: "week",
    visibleMetrics: ["sla", "tickets", "csat"],
    alertThresholds: { sla_breach: 5, response_time_min: 15 },
    inboxFilters: ["all"],
    accentColor: "purple",
    tier1AutoApprove: true,
    dashboardWidgets: ["sla_overview", "ticket_volume", "team_performance"],
  },
};

const TIER_MAP_ENTRIES: TierMapEntry[] = [
  { toolName: "query_tickets", tier: 0 },
  { toolName: "delegate", tier: 0 },
];
```

### Step 5: Export the DomainConfig

```typescript
import * as path from "path";
import { fileURLToPath } from "url";
import type { DomainConfig } from "../../platform/types/domain-config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const customerSupportConfig: DomainConfig = {
  name: "customer-support",
  dataSources: [],
  connectors: [SUPPORT_CONNECTOR],
  toolDefinitions: TOOL_DEFINITIONS,
  specialistConfigs: SPECIALIST_CONFIGS,
  personaConfigs: PERSONA_CONFIGS,
  validPersonas: ["support_manager"],
  defaultPersona: "support_manager",
  tierMap: TIER_MAP_ENTRIES,
  agentClassifier: (objective) => {
    if (objective.toLowerCase().includes("ticket")) return "ticket_analyst";
    return "orchestrator";
  },
  skillsDirectory: path.join(__dirname, "skills"),
  verticalName: "Customer Support",
  entityLabel: "Ticket",
  entityIdColumn: "ticket_id",
};
```

### Step 6: Register in the runtime

In `server/agent-runtime/index.ts`, add the import and switch case:

```typescript
import { customerSupportConfig } from "../domain/customer-support/index";

function getActiveDomainConfig(): DomainConfig {
  const domain = process.env.ACTIVE_DOMAIN || "factorymind";
  if (domain === "sales-analytics") return salesAnalyticsConfig;
  if (domain === "customer-support") return customerSupportConfig;
  return factoryMindConfig;
}
```

Set `ACTIVE_DOMAIN=customer-support` in `.env` and restart.

## Testing Your Domain

1. **Build check**: Run `npm run build` — confirms TypeScript types are satisfied.

2. **Unit test**: Create `server/domain/customer-support/__tests__/config.test.ts`:
   ```typescript
   import { describe, it, expect } from "vitest";
   import { customerSupportConfig } from "../index";

   describe("Customer Support Domain", () => {
     it("satisfies DomainConfig interface", () => {
       expect(customerSupportConfig.name).toBe("customer-support");
       expect(customerSupportConfig.connectors.length).toBeGreaterThan(0);
       expect(customerSupportConfig.toolDefinitions.length).toBeGreaterThan(0);
       expect(customerSupportConfig.validPersonas.length).toBeGreaterThan(0);
     });
   });
   ```

3. **Integration**: Set `ACTIVE_DOMAIN=customer-support`, run `npm run dev`, open http://localhost:5000, and ask a question that exercises your tools.

4. **Verify governance**: Check that your tier map covers all tools. Any tool not in the tier map defaults to the highest restriction.

## Common Mistakes

**1. Forgetting `dataSources: []`**

The field is deprecated but still required by the interface. Pass an empty array:
```typescript
dataSources: [],  // Required but deprecated — use connectors instead
```

**2. Tool `execute` function doesn't match the signature**

Every tool's `execute` must return a `DomainToolResult`:
```typescript
{ success: boolean; type: "sql_result" | "lookup_result" | "artifact" | "error"; data: unknown; rowCount?: number; durationMs: number; error?: string }
```

If you return a plain object or forget `durationMs`, the runtime will throw at execution time — not at build time (because `execute` returns `Promise<DomainToolResult>`).

**3. Connector not registered before tool executes**

Tools call `connectorRegistry.execute({ connectorId: 'your_id', ... })`. The connector must be registered in the domain's `connectors` array. The platform registers all connectors from the active domain at startup. If you reference a `connectorId` that doesn't match any connector's `id` field, you get a "Connector not found" error at runtime.

**4. Agent classifier returns a specialist that doesn't exist**

If `agentClassifier` returns `"billing_analyst"` but your `specialistConfigs` doesn't have that key, the runtime falls back to `"orchestrator"`. This works but wastes a classification step. Always ensure classifier return values match specialist config keys.
