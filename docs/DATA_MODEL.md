# Data Model Reference

This document describes the data schema, unit semantics, and relationships for FactoryMind.

## PostgreSQL Tables

### `kpi_shift_indicators`
Production KPI metrics per shift. Contains OEE/GAE breakdown and production targets.

| Column | Type | Description |
|--------|------|-------------|
| id | serial | Primary key |
| production_day | date | Production date |
| shift | integer | Shift number (0 = non-production, 1-3 = production shifts) |
| kpi_name | text | KPI identifier — always filter by `'FW4SFFW4'` |
| actual | text | Actual production count (cast to NUMERIC for math) |
| plan | text | Planned production count (cast to NUMERIC for math) |
| delta | text | Difference: actual - plan (cast to NUMERIC for math) |
| oee | text | Overall Equipment Effectiveness (cast to NUMERIC, 0-100 scale) |
| availability | text | Availability component of OEE (cast to NUMERIC) |
| performance | text | Performance component of OEE (cast to NUMERIC) |
| quality | text | Quality component of OEE (cast to NUMERIC) |
| losses_total | text | Total losses (proprietary unit — see [Unit Relationships](#kpi-losses-vs-downtime-duration-different-systems) below) |
| gae_percent | text | GAE percentage (cast to NUMERIC, 0-1 scale — multiply by 100 for display) |
| availability_percent | text | Availability percentage (cast to NUMERIC, 0-1 scale) |
| performance_percent | text | Performance percentage (cast to NUMERIC, 0-1 scale) |
| quality_percent | text | Quality percentage (cast to NUMERIC, 0-1 scale) |
| production_station | text | Station ID (320-339) or null |

**Key column note**: The column is named `shift` (not `shift_number`). Always exclude shift 0: `WHERE shift != 0`

**Indexes**: `production_day`, `kpi_name`, `production_station`  
**Row count**: ~3,121 rows  
**Date range**: 2022 to 2025

---

### `downtime_events`
Individual downtime events with 4-level classification hierarchy.

| Column | Type | Description |
|--------|------|-------------|
| id | serial | Primary key |
| production_day | date | Production date |
| shift_number | integer | Shift number (0 = non-production, 1-3 = production shifts) |
| production_station | text | Station ID or null |
| kpi_name | text | KPI identifier — always filter by `'FW4SFFW4'` |
| downtime_type | text | Level 1 classification (Organisation, Technik, Qualitaet, Kleinausfall, etc.) |
| classification_2 | text | Level 2 classification |
| classification_3 | text | Level 3 classification |
| classification_4 | text | Level 4 classification |
| downtime_duration | integer | Duration in **minutes** (NOT seconds — see [Unit Evidence](#unit-evidence-downtime_duration-is-minutes) below) |
| downtime_start | timestamp | Event start time |
| downtime_end | timestamp | Event end time |
| gae_waterfall | text | GAE waterfall category for OEE breakdown |

**Key column note**: The column is named `shift_number` (not `shift`). Always exclude shift 0: `WHERE shift_number != 0`

**Indexes**: `production_day`, `downtime_type`, `production_station`  
**Row count**: ~11,392 rows  
**Date range**: July 2025 to December 2025 (~95 days overlap with KPI data)

---

## Unit Semantics (Critical!)

### Unit Evidence: `downtime_duration` Is MINUTES

The `downtime_duration` column stores values in **minutes**, not seconds. Evidence:

1. **Timestamp verification**: For events with both `downtime_start` and `downtime_end`, the ratio `(end - start) / downtime_duration` clusters around **60** (not 1 or 3600), proving the stored value is minutes
2. **Value range**: Typical values are 1-120, which makes sense as minutes but would be implausibly short as seconds for manufacturing events
3. **No conversion needed**: Use `SUM(downtime_duration)` directly to get total minutes

### Frontend Unit Conversions

| Variable | Unit | Context | Conversion |
|----------|------|---------|------------|
| `downtime_duration` (DB) | **minutes** | Raw from database | No conversion needed |
| `lossValue` | hours | Station data, for "lost cars" | `SUM(downtime_duration) / 60` |
| `downtimeMinutes` (API) | minutes | Frontend display | Same as DB value |
| `lostCars` | decimal | Estimated lost production | `lossValue * factor` |

### Conversion Chain
```
DB (minutes) → SUM() → total minutes → /60 → hours (lossValue) → * factor → lostCars
```

### KPI Losses vs Downtime Duration: Different Systems

**`losses_total` from `kpi_shift_indicators` and `downtime_duration` from `downtime_events` are NOT directly comparable.**

- `losses_total` is a proprietary KPI-derived metric with unknown exact formula (likely involves takt time, planned production, and efficiency factors)
- `downtime_duration` is measured wall-clock time in minutes
- They represent different aspects of production loss: KPI losses are an efficiency-weighted metric; downtime duration is raw elapsed time
- **Rule**: Use `downtime_duration` when the user asks about actual time lost. Use `losses_total` only for relative KPI comparisons within the same table. Never mix or convert between them.

---

## Data Overlap Window

The two tables cover different date ranges:

| Table | Date Range | Days |
|-------|-----------|------|
| `kpi_shift_indicators` | 2022 – 2025 | ~1,100 days |
| `downtime_events` | July 2025 – Dec 2025 | ~95 days |

**Overlap**: Only July–December 2025 has both KPI and downtime data.

**Agent guidance**: If asked about downtime before July 2025, warn the user that downtime data is not available for that period. KPI data is available for the full range.

---

## Virtual Station: NO_STATION

Represents "unassigned" downtime events where:
- `production_station IS NULL`, OR
- `production_station = ''`, OR  
- `production_station::int NOT BETWEEN 320 AND 339`

**Valid station range**: 320-339

---

## Data Still in CSV

| Data Type | File | Notes |
|-----------|------|-------|
| Q-Stops | `attached_assets/...qstops...csv` | Quality stop events |
| PLC Messages | `attached_assets/...plc_messages...csv` | Machine messages |

These are loaded via `MemStorage` and delegated from `PostgresStorage`.

---

## Zone Mapping (UI Display)

| Station Range | Zone Name |
|---------------|-----------|
| 320-323 | Fondsitze |
| 324-327 | Lehnen |
| 328-332 | Montage |
| 333-336 | Endmontage |
| 337-339 | Prüfung |
| 340-342 | Verpackung |
| NO_STATION | Unassigned |

---

## API Data Flow

```
PostgreSQL
    ↓
postgres-storage.ts (queries, aggregates)
    ↓
routes.ts (transforms units, adds metadata)
    ↓
Frontend (displays with proper formatting)
```
