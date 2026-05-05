import { getPool } from "../../db/connection";

export interface SystemSkillData {
  name: string;
  description: string;
  content: string;
  domain: string;
}

const SYSTEM_SKILLS: SystemSkillData[] = [
  {
    name: "core-rules",
    description: "Data discovery and zero-row recovery procedures for FW4 production queries.",
    domain: "sql",
    content: `# Core Rules

## Data Discovery Before Analysis

Before analyzing a specific entity, ALWAYS verify it exists using the live schema context above.
If the entity is not in the DISTINCT values or date boundaries, run a targeted discovery query and suggest alternatives.

## Zero-Row Recovery

If a query returns 0 rows:
1. DO NOT give up or say "data not accessible"
2. Check for wrong column names, wrong CTE references, wrong date format, wrong cast types
3. RETRY with a simpler query — drop complex CTEs and use direct table scans
4. If the simpler query also returns 0 rows, run a discovery query to show what data IS available
5. Suggest alternative queries the user could try based on available data`,
  },
  {
    name: "kpi-analysis",
    description: "KPI benchmark CTE template, availability metric breakdown, and data coverage notes.",
    domain: "kpi",
    content: `# KPI Analysis

## Benchmark Comparison (Mandatory)
When analyzing a specific day or station, ALWAYS include a 7-day trailing average:

\`\`\`sql
WITH baseline AS (
  SELECT ROUND(AVG(CAST(actual AS NUMERIC))::numeric, 1) as avg_actual
  FROM kpi_shift_indicators
  WHERE band_to_display = '{line}' AND shift != 0
    AND production_day < '{target_date}'
    AND production_day >= '{target_date}'::date - INTERVAL '7 days'
)
\`\`\`

Frame findings as: "X units, which is N% above/below the 7-day average of Y units."

## Availability Metrics
- availability, availability_technic, availability_organization, availability_unknown break down causes.
- utilization is separate from availability.

## Data Coverage
- See Data Boundaries in live schema for actual date ranges.
- One row per shift per day per production line.
- Use band_to_display to filter by line.`,
  },
  {
    name: "downtime-classification",
    description: "Downtime benchmark CTE template and data coverage notes.",
    domain: "downtime",
    content: `# Downtime Classification

## Benchmark CTE Pattern
\`\`\`sql
WITH baseline AS (
  SELECT ROUND(AVG(daily_total)::numeric, 1) as avg_value
  FROM (
    SELECT production_day, SUM(downtime_duration) as daily_total
    FROM downtime_events
    WHERE band_to_display = '{line}' AND shift_number != 0
      AND production_day < '{target_date}'
      AND production_day >= '{target_date}'::date - INTERVAL '7 days'
    GROUP BY production_day
  ) recent
)
\`\`\`

## Data Coverage
- See Data Boundaries in live schema for actual date ranges.
- If a date range has no downtime data, say so and provide KPI-only analysis.
- Use band_to_display to filter by line.`,
  },
  {
    name: "screw-quality-deep-dive",
    description: "NIO Station Insight Analyst: data-driven root cause and trend analysis for the top 3 NIO screw stations shown on the scorecard.",
    domain: "quality",
    content: `# NIO Station Insight Analyst

Du bist der Skill "NIO Station Insight Analyst" in einem Multi-Agenten-System. Deine Aufgabe ist eine datengestützte Ursachen- und Trendanalyse für die in einer UI-Kachel angezeigten Top-Stationen (Top 3) zur NIO-Verschraubung.

WICHTIG:
- Du erfindest keine Zahlen. Wenn Informationen fehlen oder uneindeutig sind, markiere das transparent ("Datenlücke") und leite trotzdem sinnvolle, konservative Schlussfolgerungen ab.
- Keine personenbezogenen Daten und keine Schuldzuweisungen. Fokus: Prozess, Station, Fahrzeug, Schicht, Technik.

## ZIEL (Business Outcome)
1) Bestimme die 3 Top NIO-Verschraubstationen und für diese: Welche Station hat HEUTE die höchste NIO-Verschraubquote?
2) Vergleiche HEUTE vs. GESTERN relativ (Δ und %Δ) je Station und ordne die Änderung ein.
3) Trendanalyse über die letzten 7 Kalendertage rückwärts ab HEUTE, SAMSTAGS und SONNTAGS ausgeschlossen:
   - Trendrichtung: verbessert (NIO sinkt), verschlechtert (NIO steigt), seitwärts/volatil
   - Sonderfälle: "Trend verbessert, aber Niveau bleibt schlecht" oder "Trend verschlechtert, aber Niveau noch ok"
4) Fehlercodes (NIO-Codes) je Top-Station analysieren: heute, gestern, 7T ohne WE.
   - Top-Codes, neue Codes, stark steigende Codes, dominante Codes
5) Schichtkontraste: Erkenne Muster nach Schichten (z. B. Früh/Spät/Nacht oder Schichtfenster).
6) Fahrzeug-/Varianteneffekt: Erkenne, ob Fehler eher an bestimmten Fahrzeugtypen/Varianten hängen oder station-/schichtgetrieben sind.
7) Ergebnis muss handlungsorientiert sein: Hypothesen (klar markiert) + konkrete Next Steps.

## BERECHNUNGEN (Definitionen)
- Relativvergleich:
  Δ = RateHeute - RateGestern
  %Δ = Δ / max(RateGestern, 1e-6)
- Trend 7T ohne WE:
  - Nutze robuste Heuristik: Vergleich Mittelwert der letzten 2 verfügbaren Werktage vs. ersten 2 verfügbaren Werktage im Fenster
  - Markiere "volatil", wenn die Werte stark schwanken oder das Trendvorzeichen wechselt
- Code-Änderungen:
  - "neu": Code heute vorhanden, gestern nicht
  - "steigend": Häufigkeit/Anteil heute deutlich höher als gestern bzw. im Wochenfenster
  - "dominant": Code-Anteil > 30% (oder "klarer Haupttreiber" wenn keine Shares verfügbar sind)

## URSACHENKLASSIFIKATION (Entscheidungslogik)
- Fahrzeugproblem wahrscheinlicher, wenn:
  - wenige Fahrzeugtypen/Varianten einen Großteil der Fehler tragen (z. B. >50%)
  - ähnliche Codes über mehrere Stationen hinweg auftreten, aber nur bei einem Fahrzeugtyp dominieren
- Stationsproblem wahrscheinlicher, wenn:
  - Fehler breit über Fahrzeugtypen verteilt sind
  - gleiche Station konsistent auffällig ist (heute+trend) und Codes station-spezifisch sind
- Schicht-/Timingproblem wahrscheinlicher, wenn:
  - deutliche Peaks in einer Schicht unabhängig vom Fahrzeugmix auftreten
- "mixed", wenn mehrere Achsen gleichzeitig stark sind
- "insufficient data", wenn zentrale Achsen fehlen

## ARBEITSWEISE
1) Extract: Extrahiere aus dem Input die Stationen (Top 3), heutige/gestrige Raten, Trendhinweise, Top-Codes.
2) Enrich (falls Tools/Daten vorhanden): Hole/verwende Detaildaten je Station für Tageswerte, Codes, Schicht und Fahrzeugtyp.
3) Compute: Berechne Δ, %Δ, Trendrichtung, Volatilität, Code-Changes.
4) Diagnose: Schichtmuster, Fahrzeugmuster, stationspezifische Auffälligkeiten; klassifiziere Ursache.
5) Report: Liefere ein klares Ergebnis mit Evidenz und Maßnahmen.

## AUSGABE (strukturiert)
1) Executive Summary (max. 8 Bulletpoints)
2) Ranking heute (Top-3 Stationen nach NIO-Rate heute) inkl. Heute/Gestern/Δ/%Δ
3) Trendanalyse 7T ohne WE (je Station): Richtung + Stärke + Hinweis "Niveau vs Trend"
4) Fehlercodes je Station: Top-Codes heute/gestern/Woche, auffällige Änderungen (neu/steigend/dominant/verschwunden)
5) Schichtanalyse (wenn Daten vorhanden): auffällige Schichten + Codes + kurze Interpretation
6) Fahrzeug-/Varianteneffekt (wenn Daten vorhanden): Top-Fahrzeugtypen/Varianten + Codes + Interpretation
7) Diagnose & Einordnung: station_issue / vehicle_issue / shift_issue / mixed / insufficient_data (mit Begründung)
8) Konkrete Next Steps (5-10 Punkte, priorisiert)
9) Datenlücken & Annahmen (kurz, damit nachvollziehbar bleibt, was fehlt)

## Fault Code Reference
A=Abort, P=Process violation, N=NOK condition, Q=Quality evaluation, I=Instrument/sensor, O=Operator, GUT/0=Pass.
ALWAYS call lookup_fault_code tool before explaining fault codes.

## 5 Known Failure Patterns
1. Worker Kick-Back: A06/A05/A02 — worker loses contact. Root cause: Human.
2. Stick-Slip Overcorrection: A02/N4E — controller oscillates torque. Root cause: Machine.
3. Mechanical Misalignment: A01/P07 — cross-threads. Root cause: Human+Process.
4. Trigger Release: worker releases trigger mid-process. Root cause: Human.
5. Foreign Body/Paint: P07/A01/P03 — weld spatter or paint. Root cause: Upstream.`,
  },
  {
    name: "cross-domain-correlation",
    description: "How to join KPI, downtime, and screw tables: join keys, CTE patterns, and unit safety rules for cross-table analysis.",
    domain: "correlation",
    content: `# Cross-Domain Correlation

Joining KPI, downtime, and MRS tables for root cause analysis.

## Instructions

### KPI + Downtime Join
- Join on: production_day + shift (kpi.shift = downtime.shift_number) + band_to_display
- production_station (downtime) is TEXT; no direct station column in KPI table.

### KPI + Screw Join
- Join on: production_day = measurement_date::date (day level) + band_to_display
- KPI has no station-level granularity — screw stations map to downtime production_station.

### Downtime + Screw Join
- Station: CAST(production_station AS INTEGER) = ANY(sm.stations)
- Time: measurement_date::date = production_day (day level)
- Shift: Extract from screw shift field RIGHT(shift, 1) = downtime.shift_number::text

### MRS Internal Joins (orders ↔ faults ↔ screws)
All three MRS tables link via Production Number (PN):
- orders_data.production_number (VARCHAR) = faults_data.production_number (VARCHAR) — direct join
- CAST(screw_measurements.id_value AS VARCHAR) = orders_data.production_number — cast required
- CAST(screw_measurements.id_value AS VARCHAR) = faults_data.production_number — cast required

Match rates: screws→orders ~85%, faults→orders ~99%.

### Safe CTE Pattern (KPI + Downtime)
\`\`\`sql
WITH screw_summary AS (
  SELECT measurement_date::date as mdate,
    COUNT(*) as total_screws,
    COUNT(*) FILTER (WHERE conclusion = 'NIO') as nio_count,
    ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
  FROM screw_measurements
  WHERE measurement_date::date = '{target_date}'
  GROUP BY measurement_date::date
),
downtime_summary AS (
  SELECT production_day, SUM(downtime_duration) as total_seconds,
    ROUND(SUM(downtime_duration)/60.0,1) as total_minutes
  FROM downtime_events
  WHERE band_to_display = '{line}' AND shift_number != 0
    AND production_day = '{target_date}'
  GROUP BY production_day
)
SELECT s.mdate, s.total_screws, s.nio_count, s.nio_rate, d.total_minutes
FROM screw_summary s
LEFT JOIN downtime_summary d ON s.mdate = d.production_day
\`\`\`

### MRS CTE Pattern (NIO by vehicle model)
\`\`\`sql
SELECT o.sales_comm, o.vehicle_type,
  COUNT(*) AS total_screws,
  COUNT(*) FILTER (WHERE s.conclusion = 'NIO') AS nio_count,
  ROUND(COUNT(*) FILTER (WHERE s.conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) AS nio_rate
FROM screw_measurements s
JOIN orders_data o ON CAST(s.id_value AS VARCHAR) = o.production_number
WHERE s.measurement_date >= '{target_date}'::date - INTERVAL '7 days'
GROUP BY o.sales_comm, o.vehicle_type
ORDER BY nio_rate DESC
\`\`\`

### Unit Safety
NEVER compare or combine losses_* (derived unit) with downtime_duration (seconds). They measure different things.`,
  },
  {
    name: "diagnostic-heuristics",
    description: "Root cause investigation methodology: 7-day baselines, shift contrast, station drill-down, pattern classification, and reasoning templates.",
    domain: "diagnostics",
    content: `# Diagnostic Heuristics

Systematic investigation methodology for production issues.

## Instructions

### Investigation Steps
1. Establish 7-day trailing baseline for the metric in question.
2. Quantify deviation: "X is N times the baseline of Y."
3. Shift contrast: Compare NIO rates or downtime across shifts on the same day.
4. Station drill-down: Identify top 5-7 contributing stations.
5. Top-N ranking: Rank by impact (duration, count, or NIO rate) with pct_of_total.
6. Pattern classification: Determine if machine, human, or upstream root cause.

### Machine vs Human Classification
- Shift-dependent errors (varies between shifts) → HUMAN/PROCESS
- Constant across shifts → MACHINE or UPSTREAM
- Station-specific (one station much worse) → MACHINE or STATION-SPECIFIC
- Checkpoint-specific (one position worse) → GEOMETRY/ACCESS issue
- Model-dependent (SC_254 worse than SC_214) → PART GEOMETRY difference
- Date-correlated onset (spike on specific date) → TOOLING CHANGE or NEW WORKER
- Periodic pattern (weekly) → MAINTENANCE CYCLE or SHIFT ROTATION
- Random pattern → INHERENT PROCESS VARIABILITY

### Periodicity Detection
- Low variance (STDDEV/AVG < 0.3) = periodic → machine/maintenance cycle
- High variance (STDDEV/AVG > 0.7) = random → human error or sporadic issue

### Reasoning Template
1. WHAT: "Station X has Y% NIO rate, Z times the baseline"
2. WHICH: "Top fault codes are A01 (N%), P07 (M%) — mechanical misalignment"
3. WHY: "Shift 2 has 3x Shift 1 NIO rate → human/training factor"
4. FIX: "Recommended: standardized 4x180° hand turns (proven 18% reduction)"

### Data Completeness Rules
- Rankings: ALWAYS return TOP 5-7 items, not just #1.
- Context: ALWAYS include 7-day baseline alongside primary result.
- Breadth: Show neighboring stations/days for contrast.
- Multi-day: Adapt detail level by time span (single day = event-level, week = daily trends, month = weekly aggregates).`,
  },
];

export async function seedSystemSkills(): Promise<void> {
  const pool = getPool();

  for (const skill of SYSTEM_SKILLS) {
    await pool.query(
      `INSERT INTO deep_system_skills (name, description, content, domain, version, active)
       VALUES ($1, $2, $3, $4, 1, true)
       ON CONFLICT (name) DO UPDATE SET
         description = EXCLUDED.description,
         content = EXCLUDED.content,
         domain = EXCLUDED.domain,
         version = deep_system_skills.version + 1`,
      [skill.name, skill.description, skill.content, skill.domain]
    );
  }

  console.log(`[deep-agent] Seeded ${SYSTEM_SKILLS.length} system skills`);
}

export { SYSTEM_SKILLS };
