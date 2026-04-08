# FactoryMind -- AI Agent Architecture

> Last updated: 2026-04-08

## Pipeline Overview

When a user sends a message, it flows through a **4-node LangGraph pipeline** with SSE real-time streaming:

```
User Message -> [Load Context] -> [Router] -> [Data Analyst] -> [Response Generator] -> Structured Answer
```

**Graph definition:** `server/agent/graph.ts`
**State schema:** `server/agent/state.ts`
**Configuration:** `server/agent/config.ts`

---

## Architecture Diagram

```mermaid
flowchart TB
    subgraph Frontend["Frontend (React + Recharts)"]
        UI["Copilot Chat Panel"]
        Blocks["BlockRenderer<br/>(7 block types)"]
        Actions["Action Buttons<br/>(navigate, filter, compare)"]
        Suggestions["Context-Aware<br/>Suggestion Chips"]
        Scanner["Issue Scanner Cards<br/>(auto-load on open)"]
    end

    subgraph SSE["SSE Stream (copilot-routes.ts)"]
        direction LR
        EP_MSG["POST /threads/:id/messages"]
        EP_ISS["GET /copilot/issues"]
        Events["Events:<br/>progress | message | error | done"]
    end

    subgraph Pipeline["LangGraph 4-Node Pipeline (graph.ts)"]
        direction TB

        N1["<b>Node 1: Load Context</b><br/><i>load-context.ts</i><br/>─────────────────<br/>A. Schema Context (cached)<br/>  • information_schema query<br/>  • Semantic Dictionary<br/>  • SQL patterns &amp; rules<br/>B. Live Stats (30-min TTL)<br/>  • Latest dates, avg delta<br/>  • NIO rate, type distribution"]

        N2["<b>Node 2: Router</b><br/><i>router.ts — gpt-4.1-mini</i><br/>─────────────────<br/>Classifies question via<br/>tool-calling pattern"]

        N2 -->|"analyze_data<br/>(~95%)"| Enrich
        N2 -->|"respond_directly<br/>(greetings, meta)"| N4
        N2 -->|"ask_clarification<br/>(rare)"| EndNode["__end__"]

        Enrich["Cross-Domain Enrichment<br/>+ Question Decomposition<br/>(numbered sub-analyses)"]
        Enrich --> N3

        subgraph ReAct["ReAct Loop (max 5 iterations)"]
            N3["<b>Node 3: Data Analyst</b><br/><i>data-analyst.ts — gpt-4.1</i><br/>─────────────────<br/>Domain Knowledge:<br/>• 18 SQL rules<br/>• 145+ fault codes<br/>• 5 failure patterns<br/>• Station layout 320-339<br/>• Shift analysis patterns<br/>• Temporal detection"]
            SQL["execute_sql tool<br/><i>execute-sql.ts</i><br/>─────────────────<br/>• SELECT/WITH only<br/>• Table whitelist<br/>• Auto LIMIT 500<br/>• 30s timeout"]
            N3 -->|"Think → Write SQL"| SQL
            SQL -->|"Results → Think again"| N3
        end

        N4["<b>Node 4: Response Generator</b><br/><i>response-generator.ts — gpt-4.1</i><br/>─────────────────<br/>Structured Output (Zod):<br/>• text, metric_cards<br/>• bar_chart, line_chart<br/>• comparison_table<br/>• waterfall, action_buttons<br/>─────────────────<br/>5-Layer Structure:<br/>Headline → Numbers →<br/>Chart → Interpretation →<br/>Next Steps"]

        N1 --> N2
        N3 -->|"analystFindings<br/>+ analystDataSets"| N4
    end

    subgraph IssueScanner["Proactive Issue Scanner (issue-scanner.ts)"]
        direction TB
        Diag["8 Parallel Diagnostic Queries<br/>(10s timeout each)"]
        Rank["gpt-4.1-mini<br/>Rank &amp; Format<br/>(up to 5 issue cards)"]
        Diag --> Rank
    end

    subgraph Storage["Persistence"]
        PG[("PostgreSQL<br/>─────────────────<br/>• kpi_shift_indicators<br/>• downtime_events<br/>• screw_measurements<br/>• copilot_threads")]
        Checkpoint["PostgresSaver<br/>(LangGraph state<br/>checkpointing)"]
    end

    UI -->|"User message<br/>+ UI context"| EP_MSG
    UI -->|"Panel opens"| EP_ISS
    EP_MSG -->|"graph.streamEvents()"| N1
    EP_ISS --> Diag
    N4 -->|"responseBlocks[]"| Events
    Events -->|"SSE stream"| Blocks
    Rank -->|"Issue cards"| Scanner
    Blocks --> Actions
    Blocks --> Suggestions
    Actions -->|"Trigger navigation<br/>or filter changes"| UI

    N3 -.->|"SQL queries"| PG
    Diag -.->|"SQL queries"| PG
    Pipeline -.->|"State checkpoint"| Checkpoint
    Checkpoint -.-> PG

    classDef nodeStyle fill:#1a1a2e,stroke:#16213e,color:#e0e0e0
    classDef frontendStyle fill:#0f3460,stroke:#533483,color:#e0e0e0
    classDef storageStyle fill:#1a1a2e,stroke:#e94560,color:#e0e0e0
    classDef sseStyle fill:#162447,stroke:#1f4068,color:#e0e0e0
```

### Text-Based Overview (for non-Mermaid renderers)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        FRONTEND (React + Recharts)                         │
│  ┌──────────────┐  ┌────────────────┐  ┌───────────┐  ┌────────────────┐  │
│  │  Chat Panel   │  │ Block Renderer │  │ Suggestion│  │ Issue Scanner  │  │
│  │  (input +     │  │ (7 block types)│  │   Chips   │  │   Cards        │  │
│  │   messages)   │  │                │  │           │  │ (auto-load)    │  │
│  └──────┬───────┘  └───────▲────────┘  └───────────┘  └───────▲────────┘  │
│         │                  │                                   │           │
└─────────┼──────────────────┼───────────────────────────────────┼───────────┘
          │ POST /threads/   │ SSE events                GET /copilot/issues
          │ :id/messages     │ (progress|message|done)          │
          ▼                  │                                   │
┌─────────────────────────────────────────────┐    ┌─────────────┴──────────┐
│          LANGGRAPH PIPELINE (SSE)           │    │   ISSUE SCANNER        │
│                                             │    │                        │
│  ┌─────────────────────────────────────┐    │    │  8 parallel SQL queries│
│  │  Node 1: LOAD CONTEXT              │    │    │  (Promise.allSettled)  │
│  │  • Schema + Semantic Dictionary     │    │    │         │              │
│  │  • Live Stats (30-min cache)        │    │    │         ▼              │
│  └──────────────┬──────────────────────┘    │    │  gpt-4.1-mini ranks   │
│                 ▼                           │    │  → up to 5 cards      │
│  ┌─────────────────────────────────────┐    │    └────────────────────────┘
│  │  Node 2: ROUTER (gpt-4.1-mini)     │    │
│  │  Tool-calling classification        │    │
│  └──┬──────────┬───────────────┬───────┘    │
│     │          │               │             │
│  analyze    respond         ask_             │
│  _data     _directly     clarification      │
│  (~95%)       │               │              │
│     │         │            ┌──▼──┐           │
│     ▼         │            │ END │           │
│  ┌──────┐     │            └─────┘           │
│  │Enrich│     │                              │
│  │+ De- │     │                              │
│  │compose│    │                              │
│  └──┬───┘     │                              │
│     ▼         │                              │
│  ┌─────────────────────────────────────┐     │
│  │  Node 3: DATA ANALYST (gpt-4.1)    │     │
│  │  ┌───────────────────────────────┐  │     │
│  │  │     ReAct Loop (≤5 iters)     │  │     │
│  │  │                               │  │     │
│  │  │  Think → SQL → Execute → Read │  │     │
│  │  │    ▲                     │    │  │     │
│  │  │    └─────────────────────┘    │  │     │
│  │  └───────────────────────────────┘  │     │
│  │  Domain: 145+ fault codes, 18 SQL   │     │
│  │  rules, 5 failure patterns, shifts  │     │
│  └──────────────┬──────────────────────┘     │
│                 │                             │
│                 ▼                             │
│  ┌─────────────────────────────────────┐     │
│  │  Node 4: RESPONSE GENERATOR        │◄────┘
│  │  (gpt-4.1, structured output)      │
│  │                                     │
│  │  5-Layer Structure:                 │
│  │  1. Headline (text)                 │
│  │  2. Key Numbers (metric_cards)      │
│  │  3. Visual (bar/line/waterfall)     │
│  │  4. Interpretation (text)           │
│  │  5. Next Steps (action_buttons)     │
│  └──────────────┬──────────────────────┘
│                 │                        
│                 ▼ responseBlocks[]       
│            SSE Stream out               
└─────────────────────────────────────────┘
                  │
          ┌───────┴───────┐
          ▼               ▼
┌──────────────┐  ┌──────────────────┐
│  PostgreSQL  │  │  PostgresSaver   │
│  (data +     │  │  (LangGraph      │
│   threads)   │  │   checkpoints)   │
└──────────────┘  └──────────────────┘
```

---

## Thread Management and SSE Streaming

**File:** `server/agent/copilot-routes.ts`

Conversation threads are stored in PostgreSQL (`copilot_threads` table with raw SQL, not Drizzle).

**API Endpoints:**

- POST `/api/copilot/threads` -- Create new thread (generates UUID)
- GET `/api/copilot/threads` -- List user recent threads (last 50)
- DELETE `/api/copilot/threads/:threadId` -- Delete a thread
- GET `/api/copilot/threads/:threadId/messages` -- Retrieve thread message history from LangGraph state
- POST `/api/copilot/threads/:threadId/messages` -- Send message (returns SSE stream)
- GET `/api/copilot/issues` -- Proactive issue scanner

**Message flow when user sends a message:**
1. Opens SSE stream (Content-Type: text/event-stream)
2. Wraps user message with UI context (selected day, station, filters, current page)
3. Feeds into LangGraph pipeline via `graph.streamEvents()` with `version: "v2"`
4. Streams `progress` events in real-time (e.g., "Querying database...", "Query returned 7 rows")
5. After pipeline completes, reads final state for `responseBlocks`
6. Sends `message` event with formatted blocks, then `done` event
7. Asynchronously generates thread title using gpt-4.1-mini (3-6 words)

**SSE Event Types:**
- `progress` -- `{ step, message }` -- Each pipeline step emits status updates via `dispatchCustomEvent`
- `message` -- `{ role, content, blocks }` -- Final formatted response with visual blocks
- `error` -- `{ error }` -- If pipeline fails
- `done` -- `{ status }` -- Stream complete ("complete" or "error")

---

## Node 1: Load Context

**File:** `server/agent/nodes/load-context.ts`

Prepares all background knowledge the AI needs before analyzing the question. Runs two parallel tasks:

### A. Schema Context (cached permanently after first build)
- Queries `information_schema.columns` for all 3 tables (kpi_shift_indicators, downtime_events, screw_measurements)
- Queries row counts per table
- Queries distinct enumeration values (downtime_types, shifts, classification_2, fault_codes, code_systems, screw conclusions, etc.)
- Appends the **Semantic Dictionary** (embedded constant `SEMANTIC_DICTIONARY`) covering:
  - Unit definitions with warnings (downtime_duration = MINUTES, losses_total = DERIVED, never mix them)
  - German-English domain vocabulary (Organisation, Kleinausfall, StillstandGesteuert, Abnehmer, Zubringer, etc.)
  - Zone names: Fondsitze (320-323), Lehnen (324-327), Montage (328-332), Endmontage (333-336), Pruefung (337-339)
  - Required SQL filters (`WHERE kpi_name = 'FW4SFFW4'`, `AND shift != 0` / `AND shift_number != 0`)
  - Table relationships and safe CTE join patterns (downtime aggregation CTE joined LEFT to KPI)
  - Classification hierarchy guidance (classification_2 = 52% populated, classification_3 = 1%, classification_4 = 0%)
  - 8 common SQL mistakes to avoid
  - 7 query pattern templates (daily production, top downtime causes, station breakdown, classification drill-down, period comparison, hourly distribution, safe KPI+downtime join)
  - Screw measurements table documentation (array operators, correlation join keys, NIO rate patterns)
  - Derived metrics formulas (lost cars, downtime share, OEE)
- Appends data date boundaries (live query: min/max dates per table, overlap window note)

### B. Live Data Statistics (refreshed every 30 minutes via DATA_STATS_TTL_MS)
- Latest dates with data for KPI and downtime tables
- Average daily downtime minutes (last 30 days)
- Average daily production delta (last 30 days)
- Overall NIO rate and total screw measurement count
- Downtime type distribution percentages
- Top 5 classification_2 values by event count

**Output to State:** `schemaContext` (enriched string combining schema + dictionary + live stats), `dataStatistics` (structured object)

**dataStatistics actual shape** (defined as `DataStatistics` interface in load-context.ts, broader than the state.ts type annotation):
- `latestKpiDate` (string | null)
- `latestDowntimeDate` (string | null)
- `latestScrewDate` (string | null)
- `avgDailyDowntimeMinutes` (number | null)
- `avgDailyDelta` (number | null)
- `screwNioRate` (number | null) -- overall NIO percentage
- `screwTotalCount` (number | null) -- total screw measurements
- `downtimeTypeDistribution` (Array of {type, percentage})
- `topClassification2` (Array of {name, count})

**Note:** The state.ts type annotation for `dataStatistics` is narrower (omits `latestScrewDate`, `screwNioRate`, `screwTotalCount`), but the runtime object includes all fields above since load-context populates the full shape.

---

## Node 2: Router

**File:** `server/agent/nodes/router.ts`
**Model:** gpt-4.1-mini

Classifies the user question and decides the next node. Uses **tool-calling pattern** with 3 tool definitions:

- `analyze_data` (~95% of questions) -- routes to `data_analyst` node via LangGraph `Command`
- `respond_directly` (greetings, capability questions) -- routes to `response_generator` node (skips analyst)
- `ask_clarification` (rare, unintelligible input) -- routes to `__end__` (returns clarification as AIMessage)

### Cross-Domain Enrichment
When routing to `analyze_data`, the router enriches the `refined_question`:
- Station questions -> appends "Also check screw quality (NIO rate) at this station for correlation"
- Day questions -> appends "Also check screw quality trends on this day"
- "Why" questions -> appends "Check downtime causes AND quality anomalies"

### Question Decomposition
For broad or multi-part questions, the router breaks them into numbered sub-analyses in the `refined_question`. The data analyst then executes these sequentially using multiple SQL queries. Examples:
- "How many NIO, which code, how to fix?" -> 3 numbered steps (aggregate -> rank codes -> explain + fix)
- "Shift patterns and root causes?" -> 4 steps (rank codes -> shift breakdown -> shift-dependent check -> classification)
- "Periodic or random? Since when?" -> 4 steps (first occurrence -> CV calculation -> shift analysis -> day-of-week)
- "How was production?" (vague) -> 3 steps (daily delta -> top stations -> NIO trends)

**Decomposition rules:**
- ALWAYS decompose: multiple sub-questions, vague/broad questions, questions asking for data AND interpretation/fixes
- NEVER decompose: simple focused questions ("what was the NIO rate yesterday?")

**Output to State:** `routerAction` (string), `dataRequest` (refined question string)

---

## Node 3: Data Analyst

**File:** `server/agent/nodes/data-analyst.ts`
**Model:** gpt-4.1

The workhorse. Operates as a **ReAct loop** -- thinks, writes SQL, executes, reads results, optionally writes more SQL:

```
Think -> Write SQL -> Execute -> Read Results -> Think -> Write More SQL -> ... -> Summarize
(up to 5 iterations, controlled by maxAnalystIterations)
```

**Tool available:** `execute_sql` (single tool, defined in `server/agent/tools/execute-sql.ts`)

**Context injected per request:**
- System prompt (the large `ANALYST_SYSTEM_PROMPT` constant)
- Schema context from Node 1 (database schema + semantic dictionary + live stats)
- User context if available (selected day, station, type, hour, date range)
- Page context guidance (calendar -> daily analysis, stations -> station-level, insights -> category breakdowns, compare -> comparative)
- The refined question from the router

### System Prompt Knowledge (all embedded in ANALYST_SYSTEM_PROMPT)

#### 1. Critical SQL Rules (18 rules)
- Always filter by `kpi_name = 'FW4SFFW4'` on KPI/downtime tables (rules 1-2)
- Always exclude shift 0 (non-production) using `AND shift != 0` (KPI) or `AND shift_number != 0` (downtime) (rule 2)
- `downtime_duration` is MINUTES -- never divide by 60 to "convert to minutes" (rule 3)
- Never compare/combine KPI `losses_*` columns with `downtime_duration` -- different units (rule 4)
- Cast KPI numeric columns: `CAST(actual AS NUMERIC)` -- stored as text (rule 5)
- Downtime data only from mid-2025; KPI data from 2022 (rule 6)
- `production_station` is TEXT -- compare as `'325'` not `325` (rule 7)
- Include ALL downtime types in queries -- no filtering out planned/Abnehmer/Zubringer (rule 8)
- Use `classification_2` for drill-downs (52% populated); don't go deeper (rule 9)
- Screw `stations` is INTEGER ARRAY -- use `ANY()` or `&&` operators (rule 12)
- `conclusion` values: `'IO'` (pass), `'NIO'` (fail) (rule 13)
- `fault_code` only meaningful for NIO results (rule 14)
- Shift format: `'YYYY-MM-DD-N'` -- `RIGHT(shift, 1)` for shift number, `LEFT(shift, 10)` for date (rule 15)
- `code_system`: `'SC_214'` (E-Class W214), `'SC_254'` (GLC X254) -- vehicle model identifiers (rule 17)
- `checkpoint` column = Ortsnummer (location number) for screw position (rule 18)

#### 2. Smart Date Resolution
- "today" / "current" -> latest date from Live Data Statistics (NOT `CURRENT_DATE`)
- "yesterday" -> one day before latest date
- "this week" / "last week" -> relative to latest date
- Never assume `CURRENT_DATE` has data -- production data may lag 1+ days

#### 3. Mandatory Benchmark Comparison
- Every analysis includes a 7-day trailing average as baseline
- CTE pattern provided for consistent baseline calculation
- Findings framed as "X minutes, which is N times the 7-day average of Y minutes"

#### 4. Screw Fault Code Reference (20+ codes)
- **A-codes** (Abort -- process aborted during screwing): A01 (run-down torque exceeded / cross-threading), A02 (torque oscillation / stick-slip), A03 (Stage 2 abort), A04 (Stage 1 abort), A05 (screwdriver slipped off), A06 (kick-back / angle monitoring abort), A20 (external abort), A32 (overrun)
- **P-codes** (Process -- parameter violation): P03 (torque gradient too high / foreign body), P07 (minimum angle not reached), P08 (torque gradient too low), P09 (time monitoring exceeded), P40 (special process error), P90 (Gruppen NIO — Group NIO, multi-spindle catch-all -- **MOST FREQUENT**), P99 (unknown)
- **N-codes** (NOK condition): N16 (retightening torque outside tolerance), N21 (screw depth not reached), N30 (angle outside tolerance), N31 (torque outside tolerance -- shift-dependent), N47 (clamp force outside tolerance), N4C (retightening torque too high), N4E (torque oscillation / stick-slip pattern -- shift-dependent)
- Each code includes: meaning in plain language, root cause, human/machine classification, specific fix recommendation

#### 5. Known Failure Patterns (from Staufen AG engineering analysis)
1. **Mechanical Misalignment** (51% of NIO, DOMINANT) -- A01/P07 -- Human+Process -- Fix: 4x180 degree hand turns before power tool
2. **Stick-Slip Overcorrection** (19%) -- A02/N4E -- Machine -- Fix: reduce transition torque from 17 to 10 Nm
3. **Foreign Body/Paint in Thread** (12.5%) -- P07/A01/P03 -- Upstream -- Fix: body/paint shop QC
4. **Worker Kick-Back** (10%) -- A06/A05/A02 -- Human -- Fix: reduce rotation speed from 16 to 8 rpm
5. **Trigger Release** (7.5%) -- Human -- Fix: training

#### 6. Station Layout (320-339)
- 320: Entry/buffer
- 321-323: GV1 Fond (rear seat, Drehlager/pivot bearings)
- 324-325: GV2 Seats (front seats, safety plates)
- 326: GV2 Fond
- 327: eLife PC
- 328: Steering wheel
- 329: Battery sensor
- 330-332: Buffer
- 333: Plus PC
- 334: GV3
- 335: Buffer
- 336-337: Door hinges
- 338: Wheel screws
- 339: Exit

**Key checkpoints:**
- 00101558/59 (Drehlager center LI/RE, Station 322/323 -- highest NIO)
- 00101564/65 (front seat LI/RE, Station 324/325)
- 00102098/99 (front seat cross/console, Station 324/325)
- 00101388/89 (wheel screws L/R, Station 338)

**Model difference:** GLC (SC_254) has ~4-5x higher NIO rate than E-Class (SC_214) at Station 323 Drehlager positions

#### 7. Shift Analysis SQL Patterns
- NIO rate by shift number: `GROUP BY RIGHT(shift, 1)`
- Shift contrast detection: if one shift has 1.5x+ NIO rate of others -> training gap or process adherence issue
- Shift-by-day heatmap: `GROUP BY LEFT(shift, 10), RIGHT(shift, 1)`
- Human-caused codes (A01, A06, A05) tend to be shift-dependent; machine codes (A02, P90) tend to be constant across shifts

#### 8. Temporal Pattern Detection
- First occurrence: `MIN(measurement_date::date)` for specific fault codes at a station
- Daily frequency trend: daily NIO counts over full data range to detect onset
- Periodicity via Coefficient of Variation: `STDDEV(nio_count) / AVG(nio_count)` -- CV<0.3 = periodic/machine, CV>0.7 = random/human, 0.3-0.7 = mixed
- Day-of-week patterns: `EXTRACT(DOW FROM measurement_date::date)`

#### 9. Multi-Day Trend Adaptation
- Single day -> event-level detail (individual fault codes, shifts, checkpoints)
- 1 week -> daily trends + top stations + top fault codes + shift comparison
- 2-4 weeks -> weekly aggregates + trend direction + top 5 failures ranked by count
- 1+ month -> weekly trend line + period-over-period comparison + structural changes

#### 10. Multi-Step Analysis
- For decomposed questions, execute queries in sequence (up to 5 tool calls)
- Query 1: aggregate overview; Query 2: ranked breakdown; Query 3+: drill-downs
- Use fault code reference knowledge to EXPLAIN codes -- don't just list raw codes

#### 11. Zero-Row Recovery
- Never say "data not accessible" -- retry with simpler query (drop complex CTEs, use direct table scans)
- If simple query also returns 0 rows -> data genuinely doesn't exist, report clearly

#### 12. Assumption Rules
- No date specified -> use selected day from user context or latest date from Live Data Statistics
- No station specified -> analyze ALL stations (320-339)
- Never ask user for column names, table structures, station IDs, or technical database details

### SQL Safety Layer

**File:** `server/agent/tools/execute-sql.ts`

- Only `SELECT` or `WITH` queries allowed (regex validation at start of string)
- Forbidden patterns: CREATE, ALTER, DROP, TRUNCATE, INSERT, UPDATE, DELETE, MERGE, GRANT, REVOKE, VACUUM, COPY, EXECUTE, pg_sleep
- Table whitelist: only `kpi_shift_indicators`, `downtime_events`, `screw_measurements` (checked via FROM/JOIN references)
- Auto-appends `LIMIT 500` if no LIMIT clause present
- 30-second `statement_timeout` per query
- String values in results truncated at 200 characters

**Retry logic:** When a query returns 0 rows or errors, the analyst loop injects a system hint encouraging simpler retry queries (up to `maxAnalystIterations - 1` retries).

**Output to State:** `sqlQueries` (array of {sql, rowCount, summary}), `analystFindings` (natural language summary), `analystDataSets` (raw {query, columns, rows, summary} for chart population)

---

## Node 4: Response Generator

**File:** `server/agent/nodes/response-generator.ts`
**Model:** gpt-4.1

Takes the analyst's findings and raw data, formats them into a **structured visual response** using Zod-validated structured output (`structuredResponseSchema`).

### 7 Block Types (Zod discriminated union)

- `text` -- Markdown narrative (headlines, interpretations, explanations)
- `metric_cards` -- 2-4 key numbers with sentiment coloring (positive/negative/neutral), each with label, value, optional delta and sentiment
- `bar_chart` -- Horizontal/vertical bars (max 10 data points), with title, data array, unit, optional orientation
- `line_chart` -- Time series (max 30 data points), with title, series array, optional axis labels and unit
- `comparison_table` -- Side-by-side comparison with title, rows containing label, valueA, valueB, delta, sentiment
- `waterfall` -- Cumulative impact chart with title, data array (each with name, value, optional isTotal flag), unit
- `action_buttons` -- Interactive buttons with label, optional icon, and action (navigate / set_filters / set_compare / navigate_and_filter)

### Mandatory 5-Layer Response Structure (for analytical responses)
1. **Headline** -- text block with ONE sentence verdict
2. **Key Numbers** -- metric_cards with 2-4 figures and "vs avg" deltas
3. **Visual Breakdown** -- chart block (bar, line, waterfall, or comparison_table)
4. **Interpretation** -- text block explaining patterns
5. **Next Steps** -- action_buttons suggesting logical next investigation

### Response Templates (11 types)

| Template | Trigger Questions | Key Blocks |
|----------|-------------------|------------|
| Daily Analysis | "How was Monday?", "What happened today?" | metric_cards (delta, downtime, OEE) + bar_chart (top categories/stations) |
| Station Deep-Dive | "What's wrong with station 323?" | metric_cards (downtime, events, NIO rate) + bar_chart (classification_2) |
| Quality Analysis | "What's the NIO rate?", "Which stations have quality issues?" | metric_cards (NIO rate, measurements) + bar_chart (by station or fault code) |
| Fault Code Deep-Dive | "Which NIO code is most frequent?", "How to fix?" | metric_cards + bar_chart (top codes ranked) + text (each code explained with root cause and fix) |
| Shift Pattern Analysis | "Do errors appear in specific shifts?" | metric_cards (overall/worst/best shift NIO) + bar_chart (by shift) + text (human vs machine interpretation) + comparison_table |
| Temporal Investigation | "Since when?", "Periodic or random?" | metric_cards (first occurrence, CV) + line_chart (daily trend) + text (periodicity classification) |
| Root Cause Classification | When analyst provides machine-vs-human analysis | text with classification framework and specific fixes |
| Quality-Downtime Correlation | "Did quality issues cause downtime?" | metric_cards (NIO + downtime) + comparison_table + text (correlation findings) |
| Period Comparison | "Compare this week vs last" | metric_cards + comparison_table |
| Overview | "What are the main issues?" | metric_cards + bar_chart (top 5 ranked) |
| Simple/Greeting | "Hello", "What can you do?" | text block only + action_buttons suggesting starting investigations |

### Root Cause Classification Framework

Used in Shift Pattern, Temporal, and Root Cause templates:

- Shift-dependent errors -> HUMAN/PROCESS (training, work standard adherence)
- Constant across shifts -> MACHINE (controller parameters, tool wear, calibration)
- Station-specific -> STATION PROCESS (geometry, access, fixture)
- Checkpoint-specific -> POSITION GEOMETRY (bore alignment, weld spatter)
- Model-dependent (SC_214 vs SC_254) -> PART DESIGN (GLC known to have 4-5x higher NIO at Drehlager)
- Date-correlated onset -> CHANGE EVENT (new parameters, new tooling, new worker batch)

### Confidence-Driven Depth
- High confidence (>70%): Present as clear conclusion
- Medium confidence (40-70%): Present as "likely" with supporting evidence
- Low confidence (<40%): Present competing hypotheses, suggest follow-ups

**Fallback:** If structured output parsing fails, falls back to plain text markdown via a separate model call.

**Output to State:** `messages` (AIMessage with response_blocks in additional_kwargs), `responseBlocks` (typed array for SSE delivery)

---

## Proactive Issue Scanner

**File:** `server/agent/issue-scanner.ts`
**Endpoint:** `GET /api/copilot/issues`

Runs **automatically when the chat panel opens** -- before the user types anything.

### Flow
1. Fetches latest dates with data (KPI, downtime, screw -- 3 parallel queries via `getLatestDates()`)
2. Builds filter clauses based on query params (includePlanned, includeAbnehmer, includeZubringer, dateFrom, dateTo)
3. Runs **8 diagnostic SQL queries** in parallel via `Promise.allSettled()` (10s timeout each):
   - `daily_production_delta` -- worst 3 days by delta, with 7-day baseline average
   - `top_downtime_stations` -- top 5 stations by total downtime minutes, with per-station baseline
   - `top_downtime_categories` -- top 5 classification_2 categories by minutes, with percentage of total
   - `peak_downtime_hours` -- top 3 hours by total downtime minutes
   - `oee_availability_drops` -- days where OEE or availability dropped >5pts below baseline
   - `quality_nio_rate_spikes` -- days where NIO rate exceeded 1.3x baseline
   - `station_quality_anomalies` -- stations where NIO rate exceeded 1.3x their baseline (unnested by station)
   - `quality_downtime_correlation` -- days where BOTH NIO rate AND downtime exceeded 1.2x baseline simultaneously
4. Feeds all non-empty results to **gpt-4.1-mini** with Zod structured output (`IssueSchema`)
5. Returns up to 5 ranked issue cards

### Issue Card Schema
`{ title, severity, metric, metricLabel, deviation, description, suggestedQuestion, icon }`

### Severity Thresholds

| Severity | Production Delta | Station Downtime | OEE Drop | NIO Rate |
|----------|-----------------|-----------------|----------|----------|
| Critical | worse than -100 | >3x baseline | >15pts | >2.5x baseline |
| High | worse than -60 | >2x baseline | >10pts | >2x baseline |
| Medium | worse than -40 | >1.5x baseline | >5pts | >1.5x baseline |
| Low | anything notable | within normal | within normal | within normal |

### Icon Mapping
- `alert_triangle` (critical), `trending_down` (production drops), `clock` (downtime), `zap` (sudden spikes), `bar_chart` (category issues), `wrench` (quality/screw issues)

### Caching
- 5-minute TTL (`CACHE_TTL = 5 * 60 * 1000`), keyed by filter combination via `buildCacheKey()`
- 15-second total timeout on the API endpoint via `Promise.race()`

---

## AI Copilot Panel (Frontend)

- **Block Rendering**: `BlockRenderer` component renders all 7 block types with interactive charts (Recharts)
- **UI Actions**: Action buttons trigger navigation, filter setting, and compare period configuration
- **Context-Aware Suggestions**: Dynamic suggestion chips based on active filters (day/station/type/hour) and current page; quality-themed suggestions (NIO rates, screw quality, correlations) integrated alongside downtime suggestions
- **Chat-Driven Compare**: "Ask AI" buttons on Compare page rows auto-open copilot with pre-filled questions via `pendingCopilotMessage` context flow

---

## State Management

**File:** `server/agent/state.ts`

LangGraph pipeline shared state (defined via `Annotation.Root`, 15 fields):

| # | Field | Type | Purpose |
|---|-------|------|---------|
| 1 | `messages` | `BaseMessage[]` | Full conversation history (human + AI), uses `messagesStateReducer` for append/merge |
| 2 | `routerAction` | `string \| null` | Router chosen action (analyze_data, respond_directly, ask_clarification) |
| 3 | `dataRequest` | `string \| null` | Refined question from router for analyst |
| 4 | `schemaContext` | `string \| null` | Database schema + semantic dictionary + live statistics |
| 5 | `sqlQueries` | `Array<{sql, rowCount, summary}>` | All SQL queries executed by analyst |
| 6 | `analystFindings` | `string \| null` | Natural language summary from data analyst |
| 7 | `synthesis` | `{rootCause: string\|null, confidence: number, reasoning: string, followUpQuestions: string[], needsMoreData: boolean, iteration: number} \| null` | Investigation synthesis state (for future depth features) |
| 8 | `investigationIteration` | `number` | Investigation depth iteration counter (default 0) |
| 9 | `userContext` | `{selectedDay, selectedStation, selectedType, selectedHour, dateRange, includePlanned?, includeAbnehmer?, includeZubringer?} \| null` | UI filters from frontend |
| 10 | `analystDataSets` | `Array<{query, columns, rows, summary}>` | Raw query results for chart population |
| 11 | `responseBlocks` | `ResponseBlock[] \| null` | Final formatted visual blocks from response generator |
| 12 | `currentPage` | `string \| null` | Which page user is on (calendar, stations, insights, compare) |
| 13 | `dataStatistics` | `{latestKpiDate, latestDowntimeDate, avgDailyDowntimeMinutes, avgDailyDelta, downtimeTypeDistribution, topClassification2} \| null` | Live baseline statistics from Load Context (runtime object also includes latestScrewDate, screwNioRate, screwTotalCount -- see Node 1 section) |
| 14 | `threadId` | `string \| null` | Conversation thread identifier |
| 15 | `userId` | `string \| null` | User identifier |

All non-`messages` fields use replace semantics (`reducer: (_, next) => next`). The `messages` field uses LangGraph's `messagesStateReducer`.

**Memory persistence:** Thread state checkpointed via `PostgresSaver` backed by PostgreSQL (`DATABASE_URL`).

---

## Configuration

**File:** `server/agent/config.ts`

### MODELS (6 entries)
| Key | Model | Used By |
|-----|-------|---------|
| `router` | gpt-4.1-mini | Router node -- question classification and decomposition |
| `dataAnalyst` | gpt-4.1 | Data Analyst node -- complex SQL reasoning |
| `synthesizer` | gpt-4.1 | Reserved for future investigation synthesis |
| `responseGenerator` | gpt-4.1 | Response Generator node -- structured output with visual blocks |
| `summarize` | gpt-4.1-mini | Thread auto-titling (3-6 word titles) |
| `issueRanker` | gpt-4.1-mini | Issue scanner severity ranking |

### AGENT_CONFIG (5 entries)
| Setting | Value | Purpose |
|---------|-------|---------|
| `maxAnalystIterations` | 5 | Max SQL queries per question (increased from 3 for multi-step analysis) |
| `maxInvestigationDepth` | 1 | Investigation recursion depth limit |
| `maxSqlRows` | 500 | Safety limit per SQL query result |
| `recursionLimit` | 75 | LangGraph recursion safety limit |
| `schemaContextMaxTokens` | 12000 | Context window budget for schema |

### ROUTER_ACTIONS (3 constants)
| Constant | Value |
|----------|-------|
| `ANALYZE_DATA` | "analyze_data" |
| `RESPOND_DIRECTLY` | "respond_directly" |
| `ASK_CLARIFICATION` | "ask_clarification" |

---

## Deep Agent Architecture

> Added 2026-04-08 — covers the multi-agent "Deep Analysis" system.

The Deep Agent is a **separate** LangGraph agent pipeline for complex, multi-step investigations. It uses a supervisor + subagent architecture with WebSocket streaming.

### Supervisor + Subagent Pattern

```
User Question → Supervisor (gpt-5.4) → delegates tasks → Subagents (parallel) → Supervisor synthesizes → Structured Response
```

- **Supervisor**: Plans the investigation, delegates to subagents, synthesizes findings
- **Subagents**: `kpi_analyst`, `downtime_analyst`, `screwing_agent`, `general-purpose`
- Each subagent has its own SQL tools and system prompt
- Subagents run in parallel when tasks are independent

**Files**: `server/deep-agent/harness/agent.ts` (graph), `server/deep-agent/subagents/definitions.ts` (subagent config)

### Model Configuration

The Deep Agent uses a **dual-endpoint** model setup:

| Role | Model | Endpoint | Reasoning |
|------|-------|----------|----------|
| Supervisor | gpt-5.4 | `DEEP_AZURE_OPENAI_ENDPOINT` (Sweden) | Yes (`effort: medium, summary: auto`) |
| Subagents | gpt-5.4 | `DEEP_AZURE_OPENAI_ENDPOINT` (Sweden) | Yes (`effort: low`) |
| Summarizer | gpt-5.4 | `DEEP_AZURE_OPENAI_ENDPOINT` (Sweden) | Yes |
| Copilot | gpt-4.1 | `AZURE_OPENAI_ENDPOINT` (West Europe) | No |

If `DEEP_AZURE_OPENAI_ENDPOINT` is unset, falls back to `AZURE_OPENAI_DEPLOYMENT` (typically `gpt-4.1`, no reasoning).

**File**: `server/deep-agent/config/models.ts`

### WebSocket Streaming Protocol

**Endpoint**: `ws://host/api/deep-agent/ws`

| Event Type | Direction | Description |
|------------|-----------|------------|
| `stream_start` | Server → Client | Analysis begun |
| `skills_loaded` | Server → Client | System + user skills loaded |
| `messages` | Server → Client | AI text chunks (throttled to 150ms batches) |
| `reasoning` | Server → Client | Model reasoning/thinking tokens |
| `subagent_start` | Server → Client | Subagent launched with task description |
| `subagent_end` | Server → Client | Subagent completed |
| `tool_start/end` | Server → Client | SQL tool execution start/complete |
| `response` | Server → Client | Final structured response (blocks) |
| `stream_end` | Server → Client | Stream complete with stats |
| `heartbeat` | Server → Client | Keep-alive every 10s |
| `error` | Server → Client | Error message |

**Proxy optimizations** (for Databricks Apps reverse proxy):
- `perMessageDeflate: false` — disables WebSocket compression
- `setNoDelay(true)` — disables TCP Nagle's algorithm
- 150ms chunk throttling — batches tiny AI message chunks

**File**: `server/deep-agent/routes.ts`

### Client-Side Rendering

The client manages Deep Agent state via React context (`deep-agent-context.tsx`):
- Subagent cards with status badges
- Investigation timeline with phases (Planning → Investigation → Synthesis)
- Reasoning trace (expandable thinking steps per subagent)
- Tool progress indicators (SQL query execution)
- Research plan checklist

**Key files**: `client/src/lib/deep-agent-context.tsx`, `client/src/components/deep-agent/deep-agent-panel.tsx`, `client/src/components/deep-agent/investigation-timeline.tsx`

### Skill System

- **System skills** (6): SQL rules, cross-domain correlation, diagnostic heuristics, downtime/KPI/screw analysis
- **User skills**: Saved from previous investigations via `save_skill` tool, loaded per-request
- Skills injected as context files into the supervisor prompt

**Files**: `server/deep-agent/skills/seed-data.ts`, `server/deep-agent/tools/save-skill.ts`

---

## Authentication & Identity

> Added 2026-04-08

**File**: `server/auth/identity.ts`

Pluggable identity resolution with auto-detection:

| Provider | Detection | Header | Used In |
|----------|-----------|--------|--------|
| `databricks` | `DATABRICKS_HOST` env var | `X-Forwarded-Email` / `X-Forwarded-User` | Production |
| `custom` | `WEBSITE_SITE_NAME` env var | Configurable (`AUTH_HEADER_EMAIL`) | Azure App Service |
| `none` | Default | `x-user-id` from client | Local dev |

**Thread ownership**: When auth is active (`detectAuthProvider() !== "none"`), thread operations (read state, delete, list) are scoped to the authenticated user. When auth is `none`, ownership checks are skipped.

**API**: `GET /api/auth/me` returns `{ userId, displayName, source }`.

---

## Key Files Summary

| File | Purpose |
|------|---------|
| `server/agent/graph.ts` | LangGraph state graph definition (4 nodes, edges), PostgresSaver checkpointer |
| `server/agent/state.ts` | Shared state schema (`Annotation.Root` with 15 fields) |
| `server/agent/config.ts` | Model names (6), iteration limits (5), router action constants (3) |
| `server/agent/copilot-routes.ts` | Express endpoints: thread CRUD, message SSE streaming, issue scanner, async title generation |
| `server/agent/nodes/load-context.ts` | Schema introspection, semantic dictionary (constant), live statistics (30-min cache) |
| `server/agent/nodes/router.ts` | Question classification via tool-calling, cross-domain enrichment, question decomposition |
| `server/agent/nodes/data-analyst.ts` | ReAct SQL loop (up to 5 iterations), fault code knowledge, shift/temporal analysis templates |
| `server/agent/nodes/response-generator.ts` | Structured output with 7 block types (Zod schemas), 11 response templates, root cause framework, fallback |
| `server/agent/tools/execute-sql.ts` | SQL validation (SELECT-only, table whitelist, forbidden patterns), row limits, timeout |
| `server/agent/issue-scanner.ts` | 8 diagnostic queries (parallel), AI-powered ranking (gpt-4.1-mini), 5-min caching |
| `server/agent/utils.ts` | Message sanitization utilities |
| `server/deep-agent/routes.ts` | Deep Agent WebSocket server, stream event serialization, chunk throttling |
| `server/deep-agent/harness/agent.ts` | Deep Agent LangGraph graph definition, supervisor + subagent orchestration |
| `server/deep-agent/harness/middleware.ts` | Tool call patching, skill injection, human-in-the-loop middleware |
| `server/deep-agent/config/models.ts` | Dual-endpoint model creation, reasoning model detection, fallback logic |
| `server/deep-agent/subagents/definitions.ts` | KPI, downtime, screwing subagent configs with domain-specific tools |
| `server/deep-agent/schemas/response.ts` | Zod schema for Deep Agent structured responses |
| `server/auth/identity.ts` | Auth provider abstraction (databricks/custom/none), `resolveUserId()` |
| `client/src/lib/deep-agent-context.tsx` | React context for Deep Agent state, WebSocket management, stream event processing |
| `client/src/components/deep-agent/investigation-timeline.tsx` | Investigation timeline UI with phases, subagent sections, reasoning bubbles |
| `docs/SCREW_KNOWLEDGE.md` | Fault code taxonomy (20+ codes), failure patterns, station layout, root cause heuristics |
