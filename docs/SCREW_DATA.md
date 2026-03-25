# Screw Measurements Data Integration

## Overview

The `screw_measurements` table stores ~2.9M screwing/assembly quality measurement results from the FW4SFFW4 production line. Each row represents one bolt/screw operation with a pass (IO) or fail (NIO) result.

**Data source**: 6 CSV files (`measurements___schrauber_mapping_*.csv`)  
**Date range**: July–December 2025  
**NIO (defect) rate**: ~1.56% overall

## Schema Design Decisions

### Columns Kept

| Column | Type | Purpose |
|--------|------|---------|
| `measurement_id` | BIGINT | Original measurement identifier |
| `measurement_date` | TIMESTAMPTZ | When the measurement was recorded |
| `plc_datetime` | TIMESTAMPTZ | PLC controller timestamp (slightly earlier than measurement_date) |
| `id_type` | TEXT | Identifier type: PN (part number), BN, VD |
| `id_value` | INTEGER | Vehicle/part number |
| `checkpoint` | TEXT | Specific screw point/operation identifier |
| `conclusion` | TEXT | Result: IO (pass) or NIO (fail) |
| `conclusion_detail` | TEXT | Human-readable description of the operation |
| `fault_code` | TEXT | Error code for NIO results (e.g., P90, A01, A02). NULL for IO or "GUT" |
| `code_system` | TEXT | Screw tool/program: SC_214 or SC_254 |
| `pmi` | TEXT | PMI identifier |
| `vehicle_location` | TEXT | Location on the vehicle |
| `q_ident_descr` | TEXT | Quality identification descriptor |
| `due_loc_descr` | TEXT | Due location descriptor |
| `shift` | TEXT | Shift identifier: 'YYYY-MM-DD-N' format (e.g., '2025-11-11-3') |
| `week` | TEXT | ISO week: 'YYYY-WW' format (e.g., '2025-35') |
| `shift_flag` | TEXT | Team: A, B, or C |
| `shift_seq_flag` | TEXT | Sequence: F (early/Fruh), S (late/Spat), N (night/Nacht) |
| `stations` | INTEGER[] | Array of station IDs where measurement was taken |

### Columns Dropped (Constants)

| Column | Value | Reason |
|--------|-------|--------|
| `plant` | Always '0500' | Constant across all rows |
| `user_id` | Always 'ANLG0000' | Automated system, no user variation |
| `workstep_type` | Always 'SC' | All rows are screw operations |
| `is_to_archive` | Always true | No analytical value |
| `workstep_id` | Unique per row | No analytical use for correlation |

### Stations Array Design

The CSV stores stations as pipe-separated strings (e.g., `"324|325"`). During import, these are parsed into PostgreSQL `INTEGER[]` arrays (e.g., `{324,325}`).

**Why arrays?**
- Multiple stations can be involved in a single measurement
- PostgreSQL GIN index on arrays enables fast containment queries
- Enables correlation with `downtime_events.production_station` via `ANY()` operator
- Invalid station values (e.g., `????|?????`) are filtered out during parsing

**Query patterns:**
```sql
-- Filter by single station
WHERE 325 = ANY(stations)

-- Filter by multiple stations (overlap)
WHERE stations && ARRAY[324,325]

-- Unnest for per-station grouping
SELECT unnest(stations) as station_id, COUNT(*) 
FROM screw_measurements 
GROUP BY 1
```

### fault_code Handling

The CSV has `fault_code = 'GUT'` for IO (pass) results. During import, 'GUT' is mapped to NULL since it conveys no fault information. Only genuine fault codes (P90, A01, A02, etc.) are preserved for NIO results.

## Correlation Architecture

### Join Keys with downtime_events

| Join Dimension | Screw Table | Downtime Table | Pattern |
|---------------|-------------|----------------|---------|
| Station | `unnest(stations)` | `CAST(production_station AS INTEGER)` | Station overlap |
| Date | `measurement_date::date` | `production_day` | Same calendar day |
| Shift | `RIGHT(shift, 1)::int` | `shift_number` | Last char of shift string |

### Correlation Patterns

**Day-level correlation**: Do days with more downtime also have higher NIO rates?
```sql
WITH screw_daily AS (
  SELECT measurement_date::date as day,
    COUNT(*) as total, 
    COUNT(*) FILTER (WHERE conclusion='NIO') as nio_count,
    ROUND(COUNT(*) FILTER (WHERE conclusion='NIO')*100.0/NULLIF(COUNT(*),0),2) as nio_rate
  FROM screw_measurements GROUP BY 1
),
downtime_daily AS (
  SELECT production_day, SUM(downtime_duration) as total_minutes
  FROM downtime_events WHERE kpi_name='FW4SFFW4' AND shift_number!=0
  GROUP BY 1
)
SELECT s.day, s.nio_rate, d.total_minutes
FROM screw_daily s
LEFT JOIN downtime_daily d ON s.day = d.production_day
ORDER BY s.day
```

**Station-level correlation**: Which stations have both high NIO rates and high downtime?
```sql
WITH screw_by_station AS (
  SELECT unnest(stations) as station,
    COUNT(*) FILTER (WHERE conclusion='NIO') as nio_count,
    ROUND(COUNT(*) FILTER (WHERE conclusion='NIO')*100.0/NULLIF(COUNT(*),0),2) as nio_rate
  FROM screw_measurements GROUP BY 1
),
downtime_by_station AS (
  SELECT CAST(production_station AS INTEGER) as station,
    SUM(downtime_duration) as total_minutes
  FROM downtime_events 
  WHERE kpi_name='FW4SFFW4' AND shift_number!=0 
    AND production_station BETWEEN '320' AND '339'
  GROUP BY 1
)
SELECT s.station, s.nio_count, s.nio_rate, d.total_minutes
FROM screw_by_station s
LEFT JOIN downtime_by_station d ON s.station = d.station
ORDER BY s.nio_rate DESC
```

## Indexes

| Index | Type | Columns | Purpose |
|-------|------|---------|---------|
| `idx_screw_measurement_id` | B-tree | measurement_id | Duplicate detection |
| `idx_screw_measurement_date` | B-tree | measurement_date | Time-range queries |
| `idx_screw_conclusion` | B-tree | conclusion | IO/NIO filtering |
| `idx_screw_checkpoint` | B-tree | checkpoint | Checkpoint drill-down |
| `idx_screw_fault_code` | B-tree | fault_code | Fault analysis |
| `idx_screw_date_conclusion` | B-tree | measurement_date, conclusion | Combined time+result queries |
| `idx_screw_shift` | B-tree | shift | Shift-based analysis |
| `idx_screw_stations_gin` | GIN | stations | Array containment queries |
| `idx_screw_code_system` | B-tree | code_system | Tool/program filtering |

## Import Process

**Script**: `server/db/import-screw-csv.ts`
**Usage**: `npx tsx server/db/import-screw-csv.ts`
**Clean import**: `CLEAR_EXISTING=true npx tsx server/db/import-screw-csv.ts`

The import:
1. Creates the table if it doesn't exist
2. Loads existing measurement_ids for duplicate detection (append mode)
3. Processes each CSV file sequentially with 1000-row batch inserts
4. Parses pipe-separated stations into integer arrays
5. Filters invalid station values (outside 320-339 range)
6. Maps fault_code='GUT' to NULL
7. Creates all indexes after data load
8. Reports summary with total count, NIO count, and date range

## AI Agent Integration

The data analyst agent has been updated to:
1. Know about screw_measurements table and its schema
2. Understand that screw_measurements has NO kpi_name column
3. Use proper array query operators for stations
4. Include NIO rate calculation patterns
5. Perform cross-table correlation queries between quality and downtime data
6. The SQL validation tool allows queries on screw_measurements
