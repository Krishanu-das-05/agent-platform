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

All three tables have a band_to_display column identifying the production line.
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
`;
