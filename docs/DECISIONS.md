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

## Future Decisions (To Be Made)

### Q-Stops and PLC Migration to PostgreSQL
**Status**: Pending  
**Context**: Currently stored in CSV, could benefit from PostgreSQL for filtering and joins.

### AI Agent Integration Architecture
**Status**: Pending  
**Context**: Need to decide on agent framework, tool definitions, and memory patterns.
