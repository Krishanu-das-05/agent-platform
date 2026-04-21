export const DEEP_AGENT_SEMANTIC_DICTIONARY = `
## Unit Definitions

downtime_events.downtime_duration:
  Unit: SECONDS
  Meaning: Elapsed time of the downtime event
  Common operations:
    - Total downtime: SUM(downtime_duration)  → result is in SECONDS
    - Average event: AVG(downtime_duration)    → result is in SECONDS
    - Convert to minutes: SUM(downtime_duration) / 60.0
    - Convert to hours: SUM(downtime_duration) / 3600.0
  WARNING: This IS seconds. Divide by 60 for minutes, by 3600 for hours.

kpi_shift_indicators.losses_total (and all losses_* columns):
  Unit: DERIVED (not minutes, not hours, not raw counts)
  Meaning: A throughput-weighted loss metric. Cannot be directly compared to downtime_duration.
  Safe uses: Relative comparisons between shifts, days, or periods ("shift 2 had 2x the losses of shift 1")
  UNSAFE: Arithmetic with downtime_duration values. These are different measurement systems.

kpi_shift_indicators.actual / plan / delta:
  Unit: UNITS PRODUCED (cars/seats)
  Meaning: actual = produced count, plan = target count, delta = actual - plan (negative = shortfall)

kpi_shift_indicators.oee:
  Unit: PERCENTAGE (0–100+)
  Meaning: Overall Equipment Effectiveness. Can exceed 100% if actual > plan.

kpi_shift_indicators.availability / utilization:
  Unit: PERCENTAGE (0–100)

kpi_shift_indicators.operation_time / business_operation_time / no_production / productive_free_time:
  Unit: MINUTES
  Meaning: Time accounting columns that break down the shift duration.

## Domain Vocabulary (German → English)

Downtime Types (downtime_type / gae_waterfall):
  Organisation       → Organizational downtime (process, scheduling, coordination issues)
  Kleinausfall        → Small failure / micro-stop (brief equipment hiccups, usually < 5 min)
  StillstandGesteuert → Planned/controlled stop (scheduled pauses, breaks)
  Technik             → Technical failure (mechanical/electrical equipment breakdown)
  Unbekannt           → Unknown cause
  Qualität/Materialversorgung → Quality / material supply issue

GAE Waterfall Categories (gae_waterfall):
  Abnehmer            → Downstream consumer/receiver (the next station is not ready to accept output)
  Zubringer           → Upstream feeder/supplier (the previous station did not deliver input)
  Pause               → Scheduled break/pause
  Freie Kapazität     → Free/unused capacity
  Logistik            → Logistics-related delay
  GAB Geplant         → Planned business absence

Classification Level 2 (classification_2 — detailed breakdown within a type):
  Abnehmer            → Downstream consumer wait
  Zubringer           → Upstream feeder wait
  QH-Klein            → Small quality hold (minor quality inspection pause)
  Nacharbeit          → Rework
  Fördertechnik       → Conveyor/transport technology failure
  geplant abgestellt  → Intentionally shut down
  Bedienen und Betreiben → Operation and running (operator-caused)
  HHG / Handlingsgerät → Handling equipment
  Anlagentechnik      → Plant/system technology
  Montage Prozess     → Assembly process issue
  IT                  → IT system failure

Zone Names (station groups — FW4 example, other lines have different ranges):
  Fondsitze     → Rear Seats (stations 320–323)
  Lehnen        → Backrests (stations 324–327)
  Montage       → Assembly (stations 328–332)
  Endmontage    → Final Assembly (stations 333–336)
  Prüfung       → Testing/QC (stations 337–339)

## Constants and Default Filters

Always include:
  WHERE band_to_display = '{line}'  -- filter by production line (e.g., 'FW4', 'IB1')
  AND shift != 0                    -- kpi_shift_indicators: exclude non-production
  AND shift_number != 0             -- downtime_events: exclude non-production

kpi_shift_indicators, downtime_events, and screw_measurements have a band_to_display column identifying the production line.
orders_data and faults_data do NOT have band_to_display — use s_costcenter/band_group for faults, and other filters (production_number, vehicle_type, sales_comm) for orders.
If the user doesn't specify a line, ask which one or analyze across all lines.
Discover available lines from the DISTINCT Values section in the schema context.

Note: The AI chat queries the FULL unfiltered dataset. Do NOT apply UI filter toggles (planned/Abnehmer/Zubringer) to SQL queries. Always include ALL downtime types and classifications so the AI can analyze the complete picture.

Station range:
  Station ranges vary by production line. Check the schema context for available stations.
  production_station is TEXT type — compare as strings (e.g., '325' not 325).

## Table Relationships

kpi_shift_indicators and downtime_events share:
  - production_day (date)
  - band_to_display (production line identifier)
  - shift concept: kpi uses 'shift', downtime uses 'shift_number' (same values: 1,2,3)

SAFE JOIN (with caution):
  JOIN ON production_day = production_day AND shift = shift_number AND band_to_display = band_to_display
  Check Data Boundaries above for actual date overlap between tables.

UNSAFE OPERATIONS:
  - NEVER compare losses_total with SUM(downtime_duration) — different units
  - Check Data Boundaries for actual date ranges before assuming data exists

RECOMMENDED PATTERN for combined queries:
  Use subqueries or CTEs, not direct JOINs:
  WITH downtime_summary AS (
    SELECT production_day, shift_number, SUM(downtime_duration) as total_seconds, ...
    FROM downtime_events WHERE ...
    GROUP BY production_day, shift_number
  )
  SELECT k.*, d.total_seconds
  FROM kpi_shift_indicators k
  LEFT JOIN downtime_summary d ON k.production_day = d.production_day AND k.shift = d.shift_number

## Derived Metrics

Lost Cars (approximate):
  = SUM(downtime_duration) / 60.0 * 0.5
  Where 0.5 cars/minute is an approximate throughput (duration is in seconds, /60 converts to minutes)
  The frontend uses shift-specific throughput from KPI plan values
  The agent should note the approximation when reporting this metric

Downtime Share (%):
  = 100.0 * SUM(downtime_duration for category) / SUM(downtime_duration total)
  Always use the same WHERE clause for numerator and denominator

OEE (Overall Equipment Effectiveness):
  Already stored in kpi_shift_indicators.oee
  Components: availability × performance × quality

## Classification Hierarchy Guidance

Level 0 (always populated): downtime_type
  → Use for: top-level category breakdowns, filtering, pareto charts

Level 1: classification_2
  → See live statistics for current population rate
  → Key values: Abnehmer, Zubringer, QH-Klein, Nacharbeit, Fördertechnik

Level 2: classification_3
  → Very sparsely populated. Almost never useful. Only use if explicitly asked.

Level 3: classification_4
  → Essentially unpopulated. Never use. Will return all NULLs.

DRILL-DOWN PATTERN:
  First query: GROUP BY downtime_type (always works)
  Follow-up:  GROUP BY classification_2 WHERE downtime_type = 'Organisation' (when asked to drill deeper)
  Never go to classification_3 or classification_4 unless specifically requested

## Common Mistakes to Avoid

1. Wrong unit conversion:
   BAD:  SUM(downtime_duration) / 60    -- this gives minutes, not hours
   GOOD: SUM(downtime_duration)          -- raw seconds
   GOOD: SUM(downtime_duration) / 60.0   -- when you want minutes
   GOOD: SUM(downtime_duration) / 3600.0 -- when you want hours

2. Missing line filter:
   BAD:  SELECT * FROM downtime_events WHERE production_day = '2025-11-28'
   GOOD: SELECT * FROM downtime_events WHERE band_to_display = 'FW4' AND production_day = '2025-11-28'

3. Including shift 0:
   BAD:  SELECT AVG(CAST(oee AS NUMERIC)) FROM kpi_shift_indicators WHERE production_day = '2025-11-28'
   GOOD: SELECT AVG(CAST(oee AS NUMERIC)) FROM kpi_shift_indicators WHERE production_day = '2025-11-28' AND shift != 0

4. Mixing measurement systems:
   BAD:  SELECT k.losses_total - SUM(d.downtime_duration) ...
   GOOD: Query each table separately and report findings independently

5. Deep classification drill-down:
   BAD:  GROUP BY classification_3    -- returns mostly NULLs
   GOOD: GROUP BY classification_2    -- meaningful categories (see live stats for population rate)

6. Station type mismatch:
   BAD:  WHERE production_station = 325    -- integer comparison on text column
   GOOD: WHERE production_station = '325'   -- text comparison

7. Querying data outside available range:
   BAD:  Assuming data exists for dates not shown in Data Boundaries
   GOOD: Check Data Boundaries for actual date ranges per table

8. Forgetting to cast KPI columns:
   BAD:  SELECT actual + plan FROM kpi_shift_indicators    -- text concatenation!
   GOOD: SELECT CAST(actual AS NUMERIC) + CAST(plan AS NUMERIC) FROM kpi_shift_indicators

9. Showing raw fault codes without descriptions:
   BAD:  SELECT s_fault_type, COUNT(*) FROM faults_data GROUP BY s_fault_type
   GOOD: SELECT s_fault_type, s_fault_type_desc_en, s_fault_type_desc_de, COUNT(*) FROM faults_data GROUP BY s_fault_type, s_fault_type_desc_en, s_fault_type_desc_de

## Screw Measurements Table

screw_measurements: see row counts in schema above
  - One row = one bolt/screw measurement result
  - conclusion: 'IO' (pass) or 'NIO' (fail)
  - fault_code: populated only for NIO results (e.g., P90, A01, A02)
  - stations: INTEGER ARRAY (e.g., {324,325}) — parsed from pipe-separated CSV values
  - checkpoint: identifies the specific screw point/operation
  - code_system: 'SC_214' or 'SC_254' — identifies the screw tool/program
  - shift: text format 'YYYY-MM-DD-N' (e.g., '2025-11-11-3')
  - shift_flag: A/B/C (team identifier)
  - shift_seq_flag: F/S/N (early/late/night)
  - measurement_date: timestamp with timezone
  - Has band_to_display column — use it to filter by production line

Station array query patterns:
  - Single station: WHERE 325 = ANY(stations)
  - Multiple stations: WHERE stations && ARRAY[324,325]
  - Unnest for grouping: SELECT unnest(stations) as station_id, ... GROUP BY 1

Correlation join keys with downtime_events:
  - Station: unnest(stations) matches CAST(production_station AS INTEGER)
  - Date: measurement_date::date = production_day
  - Shift: RIGHT(shift, 1)::int = shift_number (last char of 'YYYY-MM-DD-N')

## Query Pattern Templates

Pattern: Daily Production → SELECT production_day, shift, CAST(actual AS NUMERIC), CAST(plan AS NUMERIC), CAST(delta AS NUMERIC), CAST(oee AS NUMERIC) FROM kpi_shift_indicators WHERE band_to_display='{line}' AND shift!=0 AND production_day=?

Pattern: Top Downtime Causes → SELECT downtime_type, COUNT(*), SUM(downtime_duration) as total_seconds, ROUND(SUM(downtime_duration)/60.0,1) as total_minutes, ROUND(SUM(downtime_duration)/3600.0,1) as total_hours FROM downtime_events WHERE band_to_display='{line}' AND shift_number!=0 GROUP BY downtime_type ORDER BY total_seconds DESC

Pattern: Station Breakdown → SELECT production_station as station, COUNT(*), SUM(downtime_duration) as total_seconds, ROUND(SUM(downtime_duration)/60.0,1) as total_minutes FROM downtime_events WHERE band_to_display='{line}' AND shift_number!=0 AND production_station IS NOT NULL GROUP BY 1 ORDER BY total_seconds DESC

Pattern: Classification Drill-Down → SELECT classification_2, COUNT(*), SUM(downtime_duration) as total_seconds, ROUND(SUM(downtime_duration)/60.0,1) as total_minutes FROM downtime_events WHERE band_to_display='{line}' AND shift_number!=0 AND downtime_type=? AND classification_2 IS NOT NULL GROUP BY classification_2 ORDER BY total_seconds DESC

Pattern: Period Comparison → Use CTEs with period_a and period_b, then FULL OUTER JOIN or UNION ALL

Pattern: Hourly Distribution → SELECT EXTRACT(HOUR FROM downtime_start) as hour, COUNT(*), SUM(downtime_duration) as total_seconds, ROUND(SUM(downtime_duration)/60.0,1) as total_minutes FROM downtime_events WHERE band_to_display='{line}' AND shift_number!=0 AND downtime_start IS NOT NULL GROUP BY 1 ORDER BY 1

Pattern: Safe KPI+Downtime Join → Use CTE for downtime aggregation, then LEFT JOIN to kpi_shift_indicators on production_day AND shift=shift_number AND band_to_display=band_to_display

Pattern: Daily NIO Rate → SELECT measurement_date::date as day, COUNT(*) as total, COUNT(*) FILTER (WHERE conclusion='NIO') as nio_count, ROUND(COUNT(*) FILTER (WHERE conclusion='NIO')*100.0/NULLIF(COUNT(*),0),2) as nio_rate FROM screw_measurements GROUP BY 1 ORDER BY 1

Pattern: NIO by Station → SELECT unnest(stations) as station, COUNT(*) as total, COUNT(*) FILTER (WHERE conclusion='NIO') as nio_count, ROUND(COUNT(*) FILTER (WHERE conclusion='NIO')*100.0/NULLIF(COUNT(*),0),2) as nio_rate FROM screw_measurements GROUP BY 1 ORDER BY nio_rate DESC

Pattern: Top Fault Codes → SELECT fault_code, COUNT(*) as count FROM screw_measurements WHERE conclusion='NIO' AND fault_code IS NOT NULL GROUP BY fault_code ORDER BY count DESC LIMIT 10

Pattern: Quality-Downtime Correlation → Use CTEs: screw_summary (date, nio_rate) + downtime_summary (date, total_seconds), JOIN on date

## Orders Table (orders_data)

orders_data.production_number:
  Type: VARCHAR (PK part 1)
  Meaning: Vehicle identifier (PN) — the universal join key across all MRS tables
  Join to faults: f.production_number = o.production_number
  Join to screws: CAST(s.id_value AS VARCHAR) = o.production_number

orders_data.sales_comm:
  Type: VARCHAR
  Meaning: Human-readable vehicle name (e.g., "GLC 300 D E 4MATIC"). Most useful for identifying what car this is.

orders_data.baumuster:
  Type: VARCHAR
  Meaning: 8-digit vehicle configuration code. First 3 digits = model series (e.g., "254" = C-Class platform).

orders_data.vehicle_type:
  Type: VARCHAR
  Meaning: Model type code (e.g., "X254" = GLC SUV)

orders_data.body_type:
  Type: VARCHAR
  Values: W=Sedan, V=Long version, S=Station wagon, X=SUV

orders_data.steering:
  Type: VARCHAR
  Values: "1" = left-hand drive, "2" = right-hand drive

orders_data.skid_no:
  Type: VARCHAR (PK part 2)
  Meaning: Skid identifier in Hall 46. Composite PK with production_number — a vehicle can have multiple rows for multiple skids.
  Sentinel: "__NO_SKID__" if no skid assignment found.

orders_data.hall46_entry_datetime:
  Type: TIMESTAMP
  Meaning: When vehicle first entered Hall 46. Use for date-range filtering on orders.

## Faults Table (faults_data)

faults_data uses column prefixes for lifecycle stages:
  s_* = Symptom (detection — always populated)
  c_* = Cause (diagnosis — ~47% populated)
  r_* = Rework (repair — ~18% populated)

faults_data.workstep_id:
  Type: BIGINT (PK)
  Meaning: Unique fault record identifier. One workstep_id = one fault through its entire lifecycle.

faults_data.s_costcenter:
  Type: VARCHAR
  Meaning: Cost center that detected the fault. PRIMARY filter for faults.
  H46 cost centers: 2442, 2482, 2762, 2782, 2792, 2802 → map to band_group.
  External codes: ELFE, LOGO, VEBE, etc. → cross-department faults (band_group = NULL).

faults_data.band_group:
  Type: VARCHAR
  Meaning: Collection of production bands derived from s_costcenter (e.g., "FW1/FW2/FW3/FW4").
  Coverage: ~72.6%. NULL for cross-department faults.
  WARNING: This is NOT the same as band_to_display. It contains MULTIPLE bands separated by slashes.

faults_data.s_input_timestamp:
  Type: TIMESTAMP
  Meaning: When the fault was detected/entered. Use for date-range filtering on faults.

faults_data.r_rework_duration:
  Unit: SECONDS
  Meaning: Rework time. Note: ~98% are 0 — limited signal currently.
  Convert: / 60.0 for minutes, / 3600.0 for hours.

faults_data.status_rework_state:
  Values: 0 = inline fix (on the line), 2 = offline fix (taken off-line), 9 = TBD, NULL = not yet resolved

faults_data.s_shift_flag:
  Values: A, B, C (team identifier)

faults_data.s_input_shift_flag:
  Values: F = Frühschicht (morning ~06-14), S = Spätschicht (late ~14-22), N = Nachtschicht (night ~22-06)

## MRS Table Relationships

All three MRS tables link via Production Number (PN):
  orders_data.production_number (VARCHAR)
  faults_data.production_number (VARCHAR)
  screw_measurements.id_value (INT, id_type = 'PN')

CRITICAL: screw_measurements stores PN as integer id_value. To join:
  CAST(screw_measurements.id_value AS VARCHAR) = orders_data.production_number
  CAST(screw_measurements.id_value AS VARCHAR) = faults_data.production_number

Match rates: screws→orders ~85%, faults→orders ~99%.

Band/line filtering per MRS table:
  screw_measurements → band_to_display (individual band, e.g., 'FW4')
  faults_data → s_costcenter (primary), band_group (collection of bands)
  orders_data → no band column; filter by PN, date, vehicle_type, sales_comm

## MRS Query Pattern Templates

Pattern: NIO Rate by Vehicle Model → SELECT o.sales_comm, COUNT(*) as total, COUNT(*) FILTER (WHERE s.conclusion='NIO') as nio, ROUND(COUNT(*) FILTER (WHERE s.conclusion='NIO')*100.0/NULLIF(COUNT(*),0),2) as nio_rate FROM screw_measurements s JOIN orders_data o ON CAST(s.id_value AS VARCHAR) = o.production_number WHERE s.measurement_date >= ? GROUP BY o.sales_comm ORDER BY nio_rate DESC

Pattern: Fault Rate by Model → SELECT o.sales_comm, COUNT(DISTINCT o.production_number) as vehicles, COUNT(f.workstep_id) as faults, ROUND(COUNT(f.workstep_id)::numeric/NULLIF(COUNT(DISTINCT o.production_number),0),1) as faults_per_vehicle FROM orders_data o LEFT JOIN faults_data f ON o.production_number = f.production_number GROUP BY o.sales_comm ORDER BY faults_per_vehicle DESC

Pattern: Faults by Cost Center → SELECT s_costcenter, band_group, COUNT(*) as fault_count, COUNT(*) FILTER (WHERE status_rework_state = '0') as inline_fixes, COUNT(*) FILTER (WHERE status_rework_state = '2') as offline_fixes FROM faults_data WHERE s_input_timestamp >= ? GROUP BY s_costcenter, band_group ORDER BY fault_count DESC

Pattern: Top Fault Types with Descriptions → SELECT s_fault_type, s_fault_type_desc_en, s_fault_type_desc_de, COUNT(*) as fault_count FROM faults_data WHERE s_input_timestamp >= ? GROUP BY s_fault_type, s_fault_type_desc_en, s_fault_type_desc_de ORDER BY fault_count DESC LIMIT 10

Pattern: Top Fault Locations with Descriptions → SELECT s_fault_location, s_fault_location_desc_en, s_fault_location_desc_de, COUNT(*) as fault_count FROM faults_data WHERE s_input_timestamp >= ? GROUP BY s_fault_location, s_fault_location_desc_en, s_fault_location_desc_de ORDER BY fault_count DESC LIMIT 10

Pattern: Screws → Orders Join → CAST(screw_measurements.id_value AS VARCHAR) = orders_data.production_number

Pattern: Faults → Orders Join → faults_data.production_number = orders_data.production_number
`;
