# FactoryMind Chat Upgrade — Implementation Plan

> Last updated: 2026-04-08  
> Architecture reference: [`docs/AGENT_ARCHITECTURE.md`](./AGENT_ARCHITECTURE.md)

## Goal

Transform the AI chat from a reactive Q&A tool into a proactive investigation assistant that:
1. Surfaces top production pain points automatically when the chat opens
2. Provides richer, benchmark-aware responses to every question
3. Guides the user through a logical investigation flow with actionable next steps

---

## Phase 1: Data Intelligence Layer ✅

**Objective:** Give the AI agent pre-loaded knowledge about the data landscape so it writes better queries from the first attempt.

> **Status**: Completed. All tasks implemented and deployed.

### Task 1.1 — Add Data Statistics to load_context

**File:** `server/agent/nodes/load-context.ts`

**What to build:**
- New function `buildDataStatistics()` that runs 4 SQL queries:
  1. Latest KPI date and latest downtime date
  2. Average daily downtime (minutes) and average daily delta over last 30 production days
  3. Downtime type distribution (percentage breakdown)
  4. Top 5 classification_2 values by frequency
- Cache results in-memory with 30-minute TTL (separate from schema cache)
- Inject the statistics into `schemaContext` as a new "Live Data Statistics" section
- Return statistics separately in `dataStatistics` state field for use by other nodes

**Acceptance criteria:**
- Schema context now includes live statistics section
- Statistics refresh every 30 minutes
- `dataStatistics` state field is populated after load_context runs

### Task 1.2 — Pass currentPage in userContext

**Files:** `client/src/lib/variance-context.tsx`, `client/src/components/ai-copilot-panel.tsx`

**What to build:**
- Add `currentPage` to the VarianceContext (derive from current route using `useLocation` from wouter)
- Include `currentPage` in the `userContext` object sent to `POST /api/copilot/threads/:id/messages`
- In `data-analyst.ts`, append current page context to the analyst's system context:
  - Calendar page → "User is viewing the calendar heatmap; focus on daily-level analysis"
  - Stations page → "User is viewing station grid; focus on station-level analysis"
  - Insights page → "User is viewing insights/pareto; focus on category breakdowns"
  - Compare page → "User is viewing period comparison; focus on comparative analysis"

**Dependencies:** Requires Task 1.3 (state fields) so `currentPage` can be stored in AgentState; also requires Task 2.1 (analyst prompts) for the data analyst to actually consume the page context.

**Acceptance criteria:**
- Current page name is included in every copilot message request
- Data analyst receives page context and adjusts default analysis scope

### Task 1.3 — Add State Fields

**File:** `server/agent/state.ts`

**What to build:**
- Add `currentPage: Annotation<string | null>` with default `null`
- Add `dataStatistics` annotation with the statistics shape (latestKpiDate, latestDowntimeDate, avgDailyDowntimeMinutes, avgDailyDelta, downtimeTypeDistribution, topClassification2)

**Acceptance criteria:**
- Both new fields exist in AgentState
- Existing pipeline still works with the new fields defaulting to null

---

## Phase 2: Reasoning Quality Upgrades ✅

**Objective:** Make the AI think more like an expert analyst — comparing against baselines, spotting patterns, and ranking findings by significance.

> **Status**: Completed. Models upgraded, prompts enhanced, response templates added.

### Task 2.0 — Migrate All Models to GPT-5 Series

**File:** `server/agent/config.ts`

**What to build:**
- Update the `MODELS` configuration object to use GPT-5 series models:
  - `dataAnalyst`: `gpt-4.1` → `gpt-5` (flagship — handles complex data lookups and multi-step reasoning)
  - `synthesizer`: `o4-mini` → `gpt-5.2` (strong reasoning — draws conclusions, spots patterns, ranks findings)
  - `router`: `gpt-4.1-mini` → `gpt-5.1` (fast, efficient — quick routing decisions)
  - `responseGenerator`: `gpt-4.1-mini` → `gpt-5.1` (current), then upgrade to `gpt-5` in Task 2.3
  - `summarizer`: `gpt-4.1-nano` → `gpt-5.1` (fast — only generates short thread titles)
  - `issueRanker` (new, for Task 3.2): `gpt-5.1` (fast — ranking pre-computed results)

**Why these assignments:**
- **gpt-5** is the most capable model, reserved for tasks requiring complex data lookups (Data Analyst) and reliable structured visual output (Response Builder upgrade)
- **gpt-5.2** excels at analytical reasoning, making it ideal for the Synthesizer which must interpret raw data, find root causes, and rank findings by significance
- **gpt-5.1** is fast and cost-efficient, used for straightforward tasks: routing decisions, thread titles, and issue ranking

**Acceptance criteria:**
- All model references in config.ts use GPT-5 series names
- Existing pipeline works without regressions after model swap
- No references to gpt-4.1, gpt-4.1-mini, gpt-4.1-nano, or o4-mini remain in config

### Task 2.1 — Enhance Data Analyst Prompts

**File:** `server/agent/nodes/data-analyst.ts`

**What to build:**
- **Smart date resolution block:** Inject latest dates from `dataStatistics` into the system prompt. Add instructions for resolving "today", "yesterday", "this week", "last week" to actual production dates.
- **Benchmark CTE requirement:** Add mandatory instruction to always include a 7-day trailing average as comparison baseline when analyzing specific days or stations. Include the CTE template pattern.
- **Multi-table correlation:** Add instruction to query BOTH KPI (for impact) and downtime (for cause) when the user asks "why" questions, using the safe join pattern.
- **gpt-5 prompt alignment:** Adjust prompt structure to leverage gpt-5's improved instruction following — use clearer section headers, numbered constraints, and explicit output format expectations.

**Acceptance criteria:**
- "How was today?" resolves to the latest date with data, not CURRENT_DATE
- Single-day analysis queries include a baseline CTE
- "Why was Monday bad?" triggers both KPI and downtime queries

### Task 2.2 — Tune Synthesizer

**File:** `server/agent/nodes/synthesizer.ts`, `server/agent/config.ts`

**What to build:**
- *Note: Model change to gpt-5.2 is handled in Task 2.0*
- Change temperature from 1 to 0.3
- Add three prompt sections to `SYNTHESIZER_SYSTEM_PROMPT`:
  1. **Comparative reasoning:** Frame findings relative to baselines, never report raw numbers alone
  2. **Pattern detection:** Look for recurring station/hour/classification patterns across days
  3. **Significance ranking:** Rank multiple findings by impact (lost cars → deviation ratio → recurrence frequency)

**Acceptance criteria:**
- Synthesizer output consistently uses "X is N times the average" framing
- Multiple findings are returned in impact-ranked order
- Temperature change doesn't break structured output

### Task 2.3 — Upgrade Response Generator

**Files:** `server/agent/nodes/response-generator.ts`, `server/agent/config.ts`

**What to build:**
- **Model upgrade:** Change `MODELS.responseGenerator` from `gpt-5.1` to `gpt-5` *(completes the staged upgrade from Task 2.0)*
- **Question-type templates:** Replace generic `BLOCK SELECTION RULES` with specific templates for 5 question types (daily analysis, station deep-dive, period comparison, overview, simple/greeting)
- **Response layering:** Add mandatory structure — Headline → Evidence → Detail → Interpretation → Next Steps
- **Confidence-driven depth:** Add instructions to adapt response depth based on synthesizer confidence level
- **Guided action buttons:** Add mandatory rule to always end analytical responses with 1-3 action buttons suggesting the logical next investigation step, with context-appropriate icons

**Acceptance criteria:**
- Response generator uses gpt-5
- Daily analysis questions produce metric_cards with "vs avg" deltas, a bar chart, and action buttons
- Every analytical response ends with at least one action button
- Low-confidence responses show competing explanations

---

## Phase 3: Proactive Issue Scanner ✅

**Objective:** Build the system that automatically detects and surfaces production issues when the chat opens.

> **Status**: Completed. 8 diagnostic queries, AI ranking, 5-min cache, `/api/copilot/issues` endpoint.

### Task 3.1 — Build Diagnostic Query Set

**File:** `server/agent/issue-scanner.ts` (NEW)

**What to build:**
- Function `runDiagnosticQueries(params)` that executes 5 parameterized SQL queries:
  1. **Daily delta deviation:** Compare each day's delta to its 7-day rolling average, flag days where ratio > 1.5
  2. **Station spike:** Compare each station's daily downtime to its 7-day station-specific average, flag >1.5x
  3. **Type distribution shift:** Compare today's downtime_type % breakdown to the 7-day average breakdown, flag types with >50% relative increase
  4. **Hourly concentration:** Find hours where >30% of a day's total downtime occurred
  5. **Classification anomaly:** Compare classification_2 frequency to 7-day baseline, flag >2x increases
- **Baseline window:** Use 7 most recent production days with data (not calendar days) to avoid weekend/holiday skew. If fewer than 3 production days available for baseline, skip severity classification and return raw results as `"severity": "unknown"`.
- All queries parameterized by: dateFrom, dateTo, includePlanned, includeAbnehmer, includeZubringer
- All queries apply standard filters (kpi_name = 'FW4SFFW4', shift != 0)
- Return structured results per query (not raw SQL rows)

**Acceptance criteria:**
- All 5 queries execute successfully against the production database
- Each query returns structured results with actual values and baseline values
- Filter toggles correctly modify query WHERE clauses
- Individual query failures don't crash the whole scan

### Task 3.2 — Build Issue Ranker

**File:** `server/agent/issue-scanner.ts` (same file)

**What to build:**
- Function `rankIssues(diagnosticResults, filterContext)` that:
  1. Calls gpt-5.1 with structured output (Zod schema for issue array)
  2. System prompt instructs the model to:
     - Interpret raw diagnostic results into human-readable issues
     - Assign severity (high/medium/low) based on thresholds
     - Merge related findings (same station in multiple queries → one issue)
     - Generate a suggestedQuestion for each issue
     - Rank by severity, limit to max 5
  3. Falls back to simple text formatting if AI call fails
- Define Zod schema for issue output (id, severity, title, summary, impact, evidence, suggestedQuestion)

**Acceptance criteria:**
- Returns max 5 ranked issues with severity, title, summary, impact
- Each issue has a suggestedQuestion that reads naturally
- Related findings from different queries are merged
- Graceful fallback if AI call fails

### Task 3.3 — Build Issues Endpoint + Cache

**File:** `server/agent/copilot-routes.ts`

**What to build:**
- New endpoint `GET /api/copilot/issues` with query params (dateFrom, dateTo, filters)
- In-memory cache (Map) with:
  - Key: hash of all query params
  - TTL: 15 minutes
  - Max 20 entries with LRU eviction
- Request flow:
  1. Check cache → return if hit
  2. Run `runDiagnosticQueries()` → `rankIssues()` → cache result → return
- Error handling: return `{ issues: [], error: "scan_failed" }` on failure
- Timeout: 15-second max for the entire scan

**Acceptance criteria:**
- Endpoint returns issues JSON matching the schema from AGENT_ARCHITECTURE.md
- Repeated calls within 15 min return cached results (no re-query)
- Different filter combinations get different cache entries
- Timeout prevents long-running scans from blocking

---

## Phase 4: Chat Panel Integration ✅

**Objective:** Wire the issue scanner into the chat UI so issues appear as the opening message.

> **Status**: Completed. Issue cards auto-load, click-to-investigate flow working.

### Task 4.1 — Fetch Issues on Chat Open

**File:** `client/src/components/ai-copilot-panel.tsx`

**What to build:**
- When `isOpen` becomes true AND `messages.length === 0` AND no active thread is loaded:
  1. Show a loading state (subtle skeleton or spinner, not the full progress stepper)
  2. Fetch `GET /api/copilot/issues` with current dateRange and filter toggles from VarianceContext
  3. On success with issues: construct an opening assistant message with blocks
  4. On success with no issues: show positive "No significant issues" message
  5. On failure: show standard empty state (graceful degradation)
- The opening message uses existing block types — no new components needed:
  - `text` block for the intro
  - `metric_cards` for the summary (issue count, total impact)
  - `text` blocks per issue (with severity as bold prefix)
  - `action_buttons` with one button per issue (clicking sends suggestedQuestion)

**Acceptance criteria:**
- Opening the chat with no prior conversation shows scanned issues within ~5 seconds
- Issues display as a natural-looking assistant message with visual blocks
- Clicking an issue button sends the suggestedQuestion as a user message
- Empty/error states are handled gracefully
- Issues respect current filter toggles and date range

### Task 4.2 — Connect Filters to Issue Scan

**File:** `client/src/components/ai-copilot-panel.tsx`

**What to build:**
- Pass `includePlanned`, `includeAbnehmer`, `includeZubringer` from VarianceContext to the issues endpoint
- Pass `dateRange` from VarianceContext (or the recommended date range if none selected)
- When filters change while the chat is open with the issues message showing, optionally re-fetch (or keep stale with a "refresh" indicator)

**Acceptance criteria:**
- Changing global filter toggles and re-opening chat shows issues matching the new filters
- Date range selection is reflected in the scanned range

### Task 4.3 — Proactive → Reactive Handoff

**File:** `client/src/components/ai-copilot-panel.tsx`

**What to build:**
- When user clicks an issue action button:
  1. The `suggestedQuestion` is set as the user message
  2. `handleSend()` is called with that message
  3. This creates a thread (if needed) and enters the standard reactive pipeline
  4. The reactive pipeline now benefits from all Phase 1-2 prompt upgrades
- The initial issues message stays in the chat history as the first assistant message

**Acceptance criteria:**
- Clicking an issue button smoothly transitions to a full investigation
- The investigation response uses benchmark comparisons and guided action buttons
- Chat history shows: issues message → user question → detailed investigation

---

## Phase 5: Polish & Testing ✅

**Objective:** Verify the full flow works end-to-end and handle edge cases.

> **Status**: Completed. E2E verified on Databricks deployment.

### Task 5.1 — End-to-End Flow Test

**What to verify:**
1. Open chat → issues load automatically → display as visual blocks
2. Click an issue → reactive investigation fires → response has benchmarks, charts, action buttons
3. Click an action button in the response → follow-up investigation works
4. Change filters → re-open chat → issues reflect new filters
5. Different pages (calendar, stations, insights, compare) → AI adapts analysis scope

### Task 5.2 — Edge Case Handling

**What to verify:**
1. No downtime data in selected range → "No significant issues" message
2. All diagnostic queries return empty → graceful empty state
3. Issue scanner timeout → chat opens with standard empty state
4. Very large date range → queries still perform within timeout
5. Multiple rapid chat open/close → no duplicate fetches or state corruption
6. Thread with existing messages → issues NOT re-fetched (only on empty chat)

### Task 5.3 — Update Documentation

**Files:** `replit.md`, `docs/DECISIONS.md`

**What to update:**
- Add issue scanner architecture to replit.md under Core Features
- Add model change decisions to DECISIONS.md
- Update the AI Investigation Engine description with proactive mode
- Document the new `/api/copilot/issues` endpoint

---

## Dependency Graph

```
Phase 1 (Data Intelligence)
  ├── Task 1.3 (State fields)          ← No dependencies
  ├── Task 1.1 (Data statistics)       ← Depends on 1.3
  └── Task 1.2 (currentPage)           ← Depends on 1.3

Phase 2 (Reasoning Quality)            ← Depends on Phase 1
  ├── Task 2.0 (Model migration)       ← No dependencies (do first)
  ├── Task 2.1 (Analyst prompts)       ← Depends on 1.1, 2.0
  ├── Task 2.2 (Synthesizer tune)      ← Depends on 2.0
  └── Task 2.3 (Response gen upgrade)  ← Depends on 2.0

Phase 3 (Issue Scanner)                ← Independent of Phase 2
  ├── Task 3.1 (Diagnostic queries)    ← No dependencies
  ├── Task 3.2 (Issue ranker)          ← Depends on 3.1
  └── Task 3.3 (Issues endpoint)       ← Depends on 3.1, 3.2

Phase 4 (Chat Integration)            ← Depends on Phase 3
  ├── Task 4.1 (Fetch on open)        ← Depends on 3.3
  ├── Task 4.2 (Filter connection)     ← Depends on 4.1, 1.2
  └── Task 4.3 (Handoff to reactive)   ← Depends on 4.1

Phase 5 (Testing & Docs)              ← Depends on all above
```

**Parallel opportunities:**
- Phase 2 and Phase 3 can be built in parallel (no dependencies between them)
- Within Phase 2, tasks 2.1, 2.2, and 2.3 can be done in parallel (all depend on 2.0 being done first)
- Within Phase 1, tasks 1.1 and 1.2 can be done in parallel (both depend only on 1.3)

---

## Estimated Scope

| Phase | Tasks | Key Files Changed | New Files |
|-------|-------|-------------------|-----------|
| Phase 1 | 3 | state.ts, load-context.ts, variance-context.tsx, ai-copilot-panel.tsx | — |
| Phase 2 | 4 | config.ts, data-analyst.ts, synthesizer.ts, response-generator.ts | — |
| Phase 3 | 3 | copilot-routes.ts | issue-scanner.ts |
| Phase 4 | 3 | ai-copilot-panel.tsx | — |
| Phase 5 | 3 | replit.md, DECISIONS.md | — |
| **Total** | **16 tasks** | **10 files modified** | **1 new file** |

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Diagnostic queries too slow on large date ranges | Add query timeout (5s per query), limit date range in queries, use indexed columns |
| Issue ranker produces poor descriptions | Detailed system prompt with examples; fallback to template-based formatting |
| Response generator structured output fails more with gpt-5 | Keep existing fallback path (plain text response); monitor error rate |
| Cache memory grows unbounded | LRU eviction at 20 entries; TTL ensures stale entries expire |
| Smart date resolution hallucinates dates | Inject actual dates from dataStatistics, not relative calculations by the model |
