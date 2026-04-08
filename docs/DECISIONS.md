# Architectural Decisions

This document records major technical decisions for the FactoryMind project, providing context for AI agents and developers.

## Decision Log

### 1. PostgreSQL + CSV Hybrid Storage Architecture
**Date**: January 2026  
**Status**: Active

**Context**: The application needed to migrate from CSV-only storage to a scalable database solution while maintaining compatibility with existing data formats.

**Decision**: Implement a hybrid architecture where:
- **PostgreSQL** (required) stores KPI indicators and downtime events (high-volume, queryable data)
- **CSV files** remain the source for Q-Stops and PLC messages (lower priority for migration)

**Important**: PostgreSQL is **required** for KPI and Downtime data. There is no CSV fallback for these datasets. The `DATABASE_URL` environment variable must be configured.

**Rationale**:
- PostgreSQL provides indexed queries for performance-critical operations (station filtering, date ranges)
- Hybrid approach allows incremental migration without breaking existing functionality
- `PostgresStorage` uses composition pattern - delegates to `MemStorage` for CSV-only data (Q-Stops, PLC only)

**Implementation**: `server/postgres-storage.ts` wraps `MemStorage` and overrides methods that query PostgreSQL.

---

### 2. NO_STATION Handling Logic
**Date**: January 2026  
**Status**: Active

**Context**: Downtime events may have NULL, empty, or out-of-range station values that need special handling.

**Decision**: Define `NO_STATION` as a virtual station ID representing "unassigned" downtime, matching:
- `production_station IS NULL`
- `production_station = ''` (empty string)
- `production_station::int NOT BETWEEN 320 AND 339` (outside valid station range)

**Rationale**:
- Valid stations are 320-339 (manufacturing floor layout)
- Events outside this range shouldn't be attributed to specific stations
- Grouping them as "Unassigned" enables analysis of untracked downtime

**Implementation**: SQL filters in `getDowntimeBreakdownByType()` and `getClassificationBreakdown()` use this logic.

---

### 3. Station Filtering Across All Breakdown Queries
**Date**: February 2026  
**Status**: Active

**Context**: When viewing a specific station's details, the Loss Breakdown panel was showing all stations' data instead of filtered data.

**Decision**: Apply station filtering consistently to:
- `getDowntimeBreakdownByType()` - Top-level downtime type breakdown
- `getClassificationBreakdown()` - Drill-down classification levels

**Rationale**:
- Users expect clicking a station to show only that station's data
- Consistency between station card totals and breakdown details builds trust

**Implementation**: Added `production_station` WHERE clauses with NO_STATION special handling.

---

### 4. Unit Semantics: Hours vs Minutes
**Date**: February 2026  
**Status**: Active

**Context**: Inconsistent unit handling caused display mismatches between station cards and breakdown totals.

**Decision**: Standardize on:
- **`lossValue`**: Always in **hours** (for display as "lost cars" proxy)
- **`downtimeMinutes`**: Always in **minutes** (for display in UI)
- **`totalDuration`** (from DB): Raw minutes from downtime_events

**Rationale**:
- Clear naming prevents confusion
- API transforms ensure frontend receives consistent units

**Implementation**: `routes.ts` converts `lossValue * 60` when creating `downtimeMinutes`.

---

### 5. Classification Exclusion Toggles (Abnehmer/Zubringer)
**Date**: February 2026  
**Status**: Active

**Context**: Users need the ability to exclude specific classification_2 categories (Abnehmer, Zubringer) from all downtime calculations, similar to the existing "Planned" toggle for StillstandGesteuert.

**Decision**: Implement global toggle buttons that:
- `includeAbnehmer` (default: `true`) - When false, excludes classification_2='Abnehmer'
- `includeZubringer` (default: `true`) - When false, excludes classification_2='Zubringer'

**Architecture**:
| Layer | Implementation |
|-------|----------------|
| State | `variance-context.tsx` - boolean states with setters |
| UI | `global-header.tsx` - toggle buttons with Package/Truck icons |
| API | Query params `?includeAbnehmer=false&includeZubringer=false` |
| Server | `routes.ts` - parse params (default true, !== 'false' pattern) |
| SQL | `postgres-storage.ts` - WHERE clauses in 8 query methods |

**Rationale**:
- Mirrors existing `includePlanned` pattern for consistency
- Individual boolean params over array for simpler URL debugging
- NULL-safe SQL: `(classification_2 IS NULL OR classification_2 != 'Abnehmer')`
- Defaults to included (true) per user request

**Constants**: Defined in `server/domain/constants.ts` for single source of truth.

**Affected Methods** (postgres-storage.ts):
- `getAllStationsWithLosses`, `getTrendDataFiltered`, `getDowntimeEvents`
- `getPlantSummary`, `getStationLossesFromDowntime`, `getDowntimeBreakdownByType`
- `getClassificationBreakdown`, `getCalendarHeatmap`

---

## Bug Fixes

### BF1: Abnehmer/Zubringer Toggles Not Working in Context Panel
**Date**: February 2026  
**Status**: Fixed

**Problem**: The Abnehmer/Zubringer toggle buttons in the header were not affecting the Context Panel data. Toggling these filters had no visible effect on the "Downtime by Type" breakdown.

**Root Cause Analysis**:
1. **Frontend (context-panel.tsx)**: `buildQueryParams()` was not extracting `includeAbnehmer` and `includeZubringer` from `useVariance()` context, and was not adding them to the API query parameters.
2. **Backend (routes.ts)**: The `/api/context-summary` endpoint was manually constructing its `DowntimeFilters` object instead of using the centralized `getFilters()` function, and was missing the `includeAbnehmer` and `includeZubringer` fields.

**Fix Applied**:
| File | Change |
|------|--------|
| `context-panel.tsx` (lines 94-95) | Added `includeAbnehmer`, `includeZubringer` to `useVariance()` destructuring |
| `context-panel.tsx` (lines 144-145) | Added params to `buildQueryParams()` |
| `routes.ts` (line 529) | Added `includeAbnehmer`, `includeZubringer` to query destructuring |
| `routes.ts` (lines 539-540) | Added filters to `DowntimeFilters` object |

**Validation**:
- API tested with curl: `?includeAbnehmer=false` reduces Organisation hours by ~85%
- UI toggles now correctly filter Context Panel data

---

### 6. Deep Agent Dual-Endpoint Model Configuration
**Date**: April 2026  
**Status**: Active

**Context**: The Deep Agent requires gpt-5.x reasoning models for thinking traces and supervisor planning. The primary Azure OpenAI resource (West Europe) only has gpt-4.1 deployed.

**Decision**: Support a **second Azure OpenAI endpoint** (`DEEP_AZURE_OPENAI_ENDPOINT`) specifically for the Deep Agent. When set, models are created via `ChatOpenAI` with OpenAI-compatible v1 baseURL. When unset, falls back to `AzureChatOpenAI` with the primary endpoint.

**Rationale**:
- gpt-5.x deployments may be on a different Azure region (Sweden Central) due to availability
- Copilot (gpt-4.1) and Deep Agent (gpt-5.4) have different cost/latency profiles
- Fallback behavior ensures the app runs even without the reasoning endpoint (just without reasoning traces)

**Implementation**: `server/deep-agent/config/models.ts` — `createModel()` checks `DEEP_AZURE_OPENAI_ENDPOINT` first, falls back to `AZURE_OPENAI_*`.

---

### 7. WebSocket Streaming for Deep Agent (vs SSE for Copilot)
**Date**: March 2026  
**Status**: Active

**Context**: The Deep Agent runs multi-minute analyses with supervisor + subagent orchestration. SSE (used by Copilot) is unidirectional and doesn't support mid-stream interaction.

**Decision**: Use WebSocket for Deep Agent streaming. Each question opens a new WebSocket connection. Events include: `stream_start`, `messages`, `reasoning`, `subagent_start/end`, `tool_start/end`, `response`, `stream_end`, `heartbeat`.

**Rationale**:
- Bidirectional communication enables future mid-stream clarifications and checkpoints
- WebSocket supports heartbeats to keep connections alive through proxies
- Different protocol from Copilot SSE avoids coupling the two systems

**Implementation**: `server/deep-agent/routes.ts` — WebSocketServer with `perMessageDeflate: false`, `setNoDelay(true)`, and 150ms chunk throttling for proxy compatibility.

---

### 8. Auth Provider Abstraction
**Date**: March 2026  
**Status**: Active

**Context**: The app runs in three environments with different identity mechanisms: Databricks (proxy headers), Azure App Service (custom headers), local dev (no auth).

**Decision**: Pluggable auth provider with auto-detection:
- `databricks` — reads `X-Forwarded-Email` / `X-Forwarded-User` headers
- `custom` — reads configurable headers (e.g. `X-MS-CLIENT-PRINCIPAL-NAME`)
- `none` — reads `x-user-id` from client (localStorage UUID)

**Rationale**:
- Fail-open for local dev: browser WebSocket API cannot send custom headers, so auth is skipped when `detectAuthProvider() === "none"`
- Thread ownership enforced only when auth is active (prod/staging)
- Single `resolveUserId(req)` function used everywhere server-side

**Implementation**: `server/auth/identity.ts`

---

### 9. WebSocket Chunk Throttling for Proxy Environments
**Date**: April 2026  
**Status**: Active

**Context**: On Databricks Apps deployment, the reverse proxy buffers small WebSocket frames. The server sends 900-2000+ tiny frames per question (most 1-3 chars each). The proxy batches these, so the client sees nothing until the stream ends.

**Decision**: Implement server-side chunk throttling:
- Accumulate tiny AI message chunks in a buffer
- Flush every 150ms as a single merged message
- Non-chunk events (subagent start/end, tool events) sent immediately and trigger a flush
- Disable TCP Nagle's algorithm (`setNoDelay(true)`) and WebSocket compression (`perMessageDeflate: false`)

**Rationale**:
- Reduces frame count by ~10x without adding perceptible latency
- Works with any reverse proxy without proxy-specific configuration
- Combined with Nagle disable and compression disable, frames reach the client promptly

**Implementation**: `server/deep-agent/routes.ts` — `flushChunkBuffer()` and `CHUNK_FLUSH_INTERVAL = 150`.

---

### 10. app.yaml Must Not Be Gitignored
**Date**: April 2026  
**Status**: Active

**Context**: `app.yaml` was added to `.gitignore` (likely to avoid committing secrets). This caused `databricks sync` to skip it. The workspace retained a stale `app.yaml` missing `DEEP_*` env vars, and deployments silently used the old config.

**Decision**: `app.yaml` must NOT be in `.gitignore`. It must be synced to the workspace so `databricks apps deploy` reads the latest env vars.

**Rationale**:
- `databricks sync` respects `.gitignore` — no workaround exists short of removing the entry
- Secrets in `app.yaml` should be managed via Databricks secrets or CI/CD, not `.gitignore`
- The failure mode is silent: env vars are simply UNSET, causing fallback behavior with no error

---

## Future Decisions (To Be Made)

### Q-Stops and PLC Migration to PostgreSQL
**Status**: Pending  
**Context**: Currently stored in CSV, could benefit from PostgreSQL for filtering and joins.
