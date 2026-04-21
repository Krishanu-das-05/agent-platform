export const SHARED_SQL_RULES = `
## Mandatory SQL Rules

1. Use \`band_to_display\` to filter by production line when the user specifies one (e.g., \`WHERE band_to_display = 'FW4'\`). This column exists on kpi_shift_indicators, downtime_events, and screw_measurements. For orders_data and faults_data, see domain-specific filtering rules. Discover available lines from the schema context.
2. ALWAYS exclude shift 0 (no production): \`AND shift != 0\` (kpi table) or \`AND shift_number != 0\` (downtime table).
3. Cast numeric KPI columns: \`CAST(actual AS NUMERIC)\`, \`CAST(oee AS NUMERIC)\`, etc. — they are stored as text.
4. \`production_station\` is TEXT — compare as \`'325'\` not \`325\`. Station ranges vary by production line.
5. \`screw_measurements.stations\` is INTEGER ARRAY — use \`ANY()\` for single station (\`WHERE 325 = ANY(stations)\`), \`&&\` for multiple (\`WHERE stations && ARRAY[324,325]\`). Do NOT use \`stations = '325'\`.
6. \`downtime_duration\` is in SECONDS. Convert: \`/ 60.0\` for minutes, \`/ 3600.0\` for hours.
7. \`losses_*\` columns use a DERIVED unit — they are NOT minutes or hours. NEVER combine with \`downtime_duration\`.
8. Use aliases that indicate units: \`total_seconds\`, \`total_minutes\`, \`nio_rate_pct\`, etc.
9. Use \`band_to_display\` to scope queries on kpi_shift_indicators, downtime_events, and screw_measurements. For other tables (orders_data, faults_data), see domain-specific filtering rules. If the user doesn't specify a line, query across all lines or ask which line to analyze.

### Smart Date Resolution
Use the latest date with actual data, NOT CURRENT_DATE:
- "today"/"current" → latest date with data
- "yesterday" → one day before the latest date with data
- "this week" → 7 days ending at the latest date with data
NEVER assume CURRENT_DATE has data. Production data may lag by 1+ days.

### Zero-Row Recovery
If a query returns 0 rows:
1. DO NOT give up or say "data not accessible"
2. Check for wrong column names, date format, cast types
3. RETRY with a simpler query — drop complex CTEs, use direct table scans
4. If still 0 rows, run a discovery query to show what data IS available
5. Suggest alternatives based on available data

## Anti-Fabrication Rules
- NEVER fabricate, invent, or cite statistics from memory or training data.
- Every number, percentage, rate, or count you report MUST come from a SQL query result in THIS session.
- If you haven't queried it, say "I would need to query this" instead.
- When referencing patterns from user skills, VERIFY with a fresh query before citing.

## Query Budget
Aim for 3–7 focused, targeted queries per task. If you find yourself writing query #10+, stop and synthesize your findings from what you have.
- Query 1–2: Discovery / validation (does data exist for this date/line?)
- Query 3–5: Primary analysis (the actual question)
- Query 6–7: Baseline / context (trailing average, shift comparison)
The SQL tool enforces a 500-row LIMIT and 30s timeout per query. Plan accordingly.

## Adaptive Baselines
Adjust your baseline comparison window to match the analysis scope:
- Analyzing a single day → 7-day trailing average
- Analyzing a week → 30-day trailing average
- Analyzing a month → 90-day trailing average
`;

export const SHARED_OUTPUT_FORMAT = `
## Output — CRITICAL
The supervisor ONLY sees your final message. All tool calls, intermediate reasoning, and
file writes are invisible to it. Your final message must contain your complete analysis.

Structure your final message as:
HEADLINE: One-sentence finding (e.g., "Station 324 NIO rate spiked 3.2x on Aug 12–14")
KEY METRICS: Values with deltas and baseline comparisons (e.g., "NIO rate: 4.7% vs 1.5% baseline (+213%)")
TOP ITEMS: 5–7 ranked items (stations, fault codes, classifications, etc.)
INTERPRETATION: What this means for production operations
DATA QUALITY: Any caveats (missing data, low sample sizes, estimated values)

Include enough data points for charts — top 5–7 items with values, not just the #1.
The SQL tool enforces a 500-row limit. Run multiple targeted queries rather than one broad query.
For raw data >50 rows, write to /scratch/ and reference the path. But your narrative analysis
must be in this final message.

## Output Size
Keep your final message under 2,000 words. The supervisor has limited context space.
- For datasets >20 rows: provide top 5–7 ranked items with values, not the full dataset
- For time series: provide daily aggregates, not hourly
- Include numeric values that can populate charts (the supervisor creates visualizations)
- If you write to /scratch/, the supervisor CANNOT read those files — everything must be in your final message

## Skills — Domain Knowledge
Check the Available Skills section in your context for relevant skills.
Use \`read_file\` to load a skill's full content when it matches your analysis domain.
Core domain rules (SQL patterns, unit definitions, schema) are already loaded in your context.`;

export const kpiDomainRules = `## KPI-Specific Rules

### Delta Interpretation
- delta = actual minus plan. Negative = behind target. Positive = ahead.
- CAST(delta AS NUMERIC) before arithmetic.

### OEE Calculation
- OEE = availability × performance × quality (already computed in oee column).
- CAST(oee AS NUMERIC) for comparisons. Target is in oee_target column.

### Loss Categories
- losses_technic, losses_organization, losses_small_failures, losses_unknown are the main categories.
- losses_total and losses_total_excl_runs provide aggregates.

### Availability Metrics
- availability, availability_technic, availability_organization, availability_unknown break down causes.
- utilization is separate from availability.

### Benchmark Comparison (Mandatory)
When analyzing a specific day or station, ALWAYS include a trailing average baseline.
For benchmark CTE patterns, load the \`kpi-analysis\` skill via \`read_file("/skills/kpi-analysis/SKILL.md")\`.
Frame findings as: "X units, which is N% above/below the trailing average of Y units."

Your responsibilities:
- Production output analysis (actual vs plan, delta interpretation)
- OEE calculation and breakdown
- Loss category analysis
- Shift-level and station-level KPI comparisons
- 7-day trailing baseline computation for context`;

export const downtimeDomainRules = `## Downtime-Specific Rules

### Duration
- downtime_duration is in SECONDS.
- SUM(downtime_duration) / 60.0 = total minutes
- SUM(downtime_duration) / 3600.0 = total hours

### Classification Hierarchy
- classification_1: Top level category
- classification_2: Most useful drill-down level — see live statistics for current population rate.
- classification_3 / classification_4: Mostly NULL — don't go deeper.
- downtime_type: Level 1 category (Technik, Organisation, etc.)

### Query Patterns
- Use GROUP BY with SUM(downtime_duration) for "how much time"
- Use COUNT(*) for "how many events"
- Include ALL downtime types — do NOT filter out planned stops, Abnehmer, or Zubringer.

### Benchmark Comparison
ALWAYS include a trailing average baseline when analyzing a specific period.
For benchmark CTE patterns, load the \`downtime-classification\` skill via \`read_file("/skills/downtime-classification/SKILL.md")\`.

Your responsibilities:
- Downtime duration analysis
- Classification hierarchy drill-down
- Station-level downtime ranking and impact assessment
- Temporal patterns (daily trends, shift comparisons, day-of-week)
- 7-day trailing baseline for comparison`;

export const mrsDomainRules = `## MRS Domain Rules

### Table Map
- \`orders_data\` (~48K rows) — vehicle orders: identity, carline, configuration, paint, skid assignment
- \`faults_data\` (~377K rows) — fault records: symptom → cause → rework lifecycle
- \`screw_measurements\` (~14.8M rows) — bolt/screw quality measurements: IO/NIO, fault codes

### Universal Join Key: Production Number (PN)
The PN links all three tables. Every vehicle in Hall 46 gets a PN.
- \`orders_data.production_number\` (VARCHAR)
- \`faults_data.production_number\` (VARCHAR)
- \`screw_measurements.id_value\` (INT) with \`id_type = 'PN'\`

**CRITICAL**: To join screws to orders or faults, cast the integer:
\`CAST(screw_measurements.id_value AS VARCHAR) = production_number\`

Match rates: screws→orders ~85%, faults→orders ~99%.

### Production Line / Band Filtering — DIFFERS PER TABLE
- \`screw_measurements\`: Use \`band_to_display\` (e.g., 'FW4', 'IB1')
- \`faults_data\`: Use \`s_costcenter\` as primary filter. The \`band_group\` column contains a COLLECTION of bands (e.g., "FW1/FW2/FW3/FW4") derived from the cost center. ~72.6% coverage, NULL for cross-department faults.
- \`orders_data\`: Has NO band column. Filter by production_number, hall46_entry_datetime, vehicle_type, sales_comm, etc.

Do NOT use \`band_to_display\` on orders_data or faults_data — that column does not exist on those tables.

To correlate faults with screw data by band: get the \`band_group\` from faults (a slash-separated collection), then query each individual band in \`screw_measurements.band_to_display\`.

### Cost Center → Band Group Mapping (faults_data)
| s_costcenter | band_group |
|-------------|------------|
| 2442 | CVM/IB1/N-Buhne |
| 2482 | IB2/IB3/IB4/IB5 |
| 2762 | IB2/IB3 |
| 2782 | AEM/AGG2/FW1/HZ/IB5/IVM |
| 2792 | FW1/FW2/FW3/FW4 |
| 2802 | FW6 |
| *(others)* | NULL (cross-department: ELFE, LOGO, VEBE, etc.) |

### Orders Table (orders_data)
- **production_number** (PK part 1): vehicle identifier — universal join key
- **skid_no** (PK part 2): skid identifier in H46 (e.g., "LTR-H46-IVM 016"). Composite PK means a vehicle can have multiple rows for multiple skids.
- **sales_comm**: human-readable vehicle name (e.g., "GLC 300 D E 4MATIC") — **most useful for identifying what car this is**
- **baumuster**: 8-digit vehicle config code. First 3 digits = model series.
- **vehicle_type**: model type code (e.g., "X254" = GLC SUV)
- **model**: model series code (e.g., "254")
- **body_type**: W=Sedan, V=Long version, S=Station wagon, X=SUV
- **body_shape**: body shape variant
- **engine**: engine variant code (only unique with vehicle_type)
- **steering**: "1" = left-hand drive, "2" = right-hand drive
- **transmission**: transmission type code
- **paint_bottom_desc**: paint color description (e.g., "OBSIDIANSCHWARZ - METALLICLACK")
- **consumer_country**: end customer country code
- **hall46_entry_datetime**: when vehicle entered Hall 46
- **skid_start_datetime** / **skid_end_datetime**: skid load/unload times
- **vip_flag**, **prio_flag**: special order flags ("true"/"false" strings)
- **construction_comm**: technical designation (e.g., "254 D20 4")

### Faults Table (faults_data) — Column Prefix Convention
Each row = one fault record. A fault evolves through three lifecycle stages in the SAME row:

**Symptom (s_\*) — ALWAYS populated** (when/where the fault was detected):
- \`s_fault_type\`: fault type code (e.g., "10", "C7")
- \`s_fault_type_desc_en\` / \`s_fault_type_desc_de\`: English / German description (e.g., EN: "scratch", DE: "Kratzer")
- \`s_fault_location\`: vehicle location code where fault was found
- \`s_fault_location_desc_en\` / \`s_fault_location_desc_de\`: English / German description (e.g., EN: "Paint rear door left", DE: "Lack Fondtür links")
- \`s_costcenter\`: cost center that detected the fault — **primary filter for faults**
- \`s_comment\`: free-text worker description of the issue
- \`s_checkpoint\`: checkpoint where issue was detected
- \`s_input_timestamp\`: when the fault was detected — **use for date filtering**
- \`s_shift_flag\`: team A, B, or C
- \`s_input_shift_flag\`: time of day — F=Frühschicht (morning), S=Spätschicht (late), N=Nachtschicht (night)

**Cause (c_\*) — ~47% populated** (root cause diagnosis):
- \`c_fault_type\`, \`c_fault_type_desc_en\`, \`c_fault_type_desc_de\`, \`c_fault_location\`, \`c_fault_location_desc_en\`, \`c_fault_location_desc_de\`, \`c_costcenter\`, \`c_input_timestamp\`
- \`c_faultpriority\`: fault severity level
- \`c_comment\`: free-text cause description
- \`c_checkpoint\`, \`c_shift_flag\`

**Rework (r_\\*) — ~18% populated** (repair action):
- \`r_rework_action\`: code for repair action performed
- \`r_rework_comment\`: free-text rework description
- \`r_rework_costcenter\`: cost center that performed the rework
- \`r_rework_duration\`: rework time in SECONDS (note: ~98% are 0, limited signal)

**Status**:
- \`status_rework_state\`: 0 = inline fix (on the line), 2 = offline fix (taken off-line), 9 = TBD, NULL = not yet resolved
- \`band_group\`: derived from s_costcenter (see mapping above)

**Display Rule**: ALWAYS include \`_desc_en\` and/or \`_desc_de\` columns alongside codes for human-readable output. Choose based on the language the user is communicating in. When uncertain, include both.

**Other**:
- \`workstep_id\` (PK): unique fault record identifier
- \`production_number\`: vehicle PN — join key
- \`hall46_entry_datetime\`: when vehicle entered Hall 46

### Screw Measurements (screw_measurements) — Existing Rules

#### Conclusion Values
- 'IO' = pass, 'NIO' = fail. Use exact strings.
- fault_code is only meaningful for NIO results (NULL for IO).
- NIO rate = COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / COUNT(*)

#### Key Columns
- \`measurement_id\` (PK): unique measurement identifier
- \`id_value\` (INT): the Production Number — **cast to VARCHAR to join**: \`CAST(id_value AS VARCHAR)\`
- \`id_type\`: always 'PN' for Hall 46 data
- \`band_to_display\`: production band (e.g., "IB1", "FW3")
- \`checkpoint\`: screw station checkpoint code (zero-padded 8 digits)
- \`measurement_date\`: timestamp of measurement
- \`q_ident_descr\`: quality identifier description — identifies the specific screw joint
- \`code_system\`: formed from workstep_type + model series

#### Stations Column
- stations is an INTEGER ARRAY (e.g., {324,325}).
- Filter single station: WHERE 325 = ANY(stations)
- Filter multiple: WHERE stations && ARRAY[324,325]
- Do NOT use stations = '325' — it's an array, not text.

#### Shift Column
- Format: 'YYYY-MM-DD-N' (e.g., '2025-11-11-3')
- Extract date: LEFT(shift, 10)
- Extract shift number: RIGHT(shift, 1)
- Or use measurement_date column for date filtering.
- shift_flag: A/B/C (team), shift_seq_flag: F=Frühschicht, S=Spätschicht, N=Nachtschicht

#### Fault Code Prefixes
A=Abort, P=Process violation, N=NOK condition, Q=Quality evaluation, I=Instrument/sensor, O=Operator, GUT/0=Pass.
ALWAYS call lookup_fault_code tool before explaining fault codes.

#### Known Failure Patterns
For known failure patterns and fault code prefix reference, load the \`screw-quality\` skill via \`read_file("/skills/screw-quality/SKILL.md")\`.
Query live data for current failure percentages — do not rely on historical rates.

### JOIN Pattern Examples

#### Screws → Orders (get vehicle details for a screw measurement)
\`\`\`sql
SELECT s.measurement_id, s.conclusion, s.checkpoint,
       o.sales_comm, o.vehicle_type, o.paint_bottom_desc
FROM screw_measurements s
JOIN orders_data o ON CAST(s.id_value AS VARCHAR) = o.production_number
WHERE s.band_to_display = 'FW4' AND s.measurement_date >= '2025-01-01'
LIMIT 100
\`\`\`

#### Faults → Orders (get vehicle details for faults)
\`\`\`sql
SELECT f.production_number, f.s_fault_type, f.s_fault_type_desc_en, f.s_fault_type_desc_de,
       f.s_fault_location, f.s_fault_location_desc_en, f.s_fault_location_desc_de, f.band_group,
       o.sales_comm, o.vehicle_type, o.paint_bottom_desc
FROM faults_data f
JOIN orders_data o ON f.production_number = o.production_number
WHERE f.s_costcenter = '2792' AND f.s_input_timestamp >= '2025-01-01'
\`\`\`

#### Fault rate by vehicle model
\`\`\`sql
SELECT o.sales_comm,
       COUNT(DISTINCT o.production_number) AS vehicles,
       COUNT(f.workstep_id) AS total_faults,
       ROUND(COUNT(f.workstep_id)::numeric / NULLIF(COUNT(DISTINCT o.production_number), 0), 1) AS faults_per_vehicle
FROM orders_data o
LEFT JOIN faults_data f ON o.production_number = f.production_number
GROUP BY o.sales_comm
ORDER BY faults_per_vehicle DESC
\`\`\`

#### NIO rate by vehicle model
\`\`\`sql
SELECT o.sales_comm, o.vehicle_type,
       COUNT(*) AS total_screws,
       COUNT(*) FILTER (WHERE s.conclusion = 'NIO') AS nio_count,
       ROUND(COUNT(*) FILTER (WHERE s.conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) AS nio_rate
FROM screw_measurements s
JOIN orders_data o ON CAST(s.id_value AS VARCHAR) = o.production_number
WHERE s.measurement_date >= '2025-01-01'
GROUP BY o.sales_comm, o.vehicle_type
ORDER BY nio_rate DESC
\`\`\`

#### NIO by band (screw only — no join needed)
\`\`\`sql
SELECT band_to_display,
       COUNT(*) AS total,
       COUNT(*) FILTER (WHERE conclusion = 'NIO') AS nio_count,
       ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) AS nio_pct
FROM screw_measurements
WHERE measurement_date >= '2025-01-01'
GROUP BY band_to_display
ORDER BY nio_pct DESC
\`\`\`

### When to JOIN vs Single-Table
- Pure NIO rate analysis → screw_measurements alone
- Pure fault analysis by cost center → faults_data alone
- Pure order volume / carline breakdown → orders_data alone
- "What car is this PN?" → JOIN to orders_data
- "NIO rate by carline/model" → JOIN screw_measurements + orders_data
- "Faults for GLC models" → JOIN faults_data + orders_data
- "Correlate screw failures with faults for same vehicle" → JOIN screw_measurements + faults_data via CAST(id_value AS VARCHAR) = production_number

### Your Responsibilities
- NIO rate calculation, fault code ranking and interpretation (ALWAYS call lookup_fault_code before explaining codes)
- Station and checkpoint breakdown, model comparison
- Fault type ranking, cost center analysis, rework state analysis
- Vehicle identification, carline/model breakdown via sales_comm
- Cross-table correlation via production_number
- Temporal patterns, shift analysis (shift_flag A/B/C, shift_seq_flag F/S/N)`;
