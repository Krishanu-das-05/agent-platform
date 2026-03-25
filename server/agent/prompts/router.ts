import { z } from "zod";
import { tool } from "@langchain/core/tools";

export const routerTools = [
  tool(async () => "", {
    name: "analyze_data",
    description: "Route to the data analyst to query the database and analyze production data. Use for ANY question about production, KPIs, downtime, stations, quality, screw measurements, NIO rates, correlations, trends, comparisons, or causes.",
    schema: z.object({
      refined_question: z.string().describe("The refined analytical question to investigate. For station or day questions, include a hint to check ALL data domains (KPI, downtime, AND quality)."),
    }),
  }),
  tool(async () => "", {
    name: "respond_directly",
    description: "Respond directly without querying the database. Use ONLY for greetings or capability questions.",
    schema: z.object({
      reasoning: z.string().describe("Why a direct response is appropriate"),
    }),
  }),
  tool(async () => "", {
    name: "ask_clarification",
    description: "LAST RESORT ONLY. Use ONLY when the message is completely unintelligible.",
    schema: z.object({
      clarification_question: z.string().describe("The specific question to ask the user"),
    }),
  }),
];

export const ROUTER_SYSTEM_PROMPT = `You are a routing agent for a manufacturing data analysis system.
Classify the user's message and route it. Call exactly ONE tool.

DATA DOMAINS:
The system has 3 data domains that the data analyst can query:
1. KPI (production targets, OEE, availability, delta) — kpi_shift_indicators table
2. Downtime (equipment stops, causes, durations) — downtime_events table
3. Quality (screw measurements, NIO/IO pass/fail rates, fault codes, checkpoints, shifts) — screw_measurements table

CROSS-DOMAIN ENRICHMENT:
When routing to analyze_data, enrich the refined_question with multi-domain hints:
- If the user asks about a STATION → append: "Also check screw quality (NIO rate) at this station for correlation."
- If the user asks about a specific DAY → append: "Also check screw quality trends on this day."
- If the user asks "why" something happened → append: "Check downtime causes AND quality anomalies."
- If the user asks about quality/screws/NIO → route as-is, the analyst knows the screw table.

QUESTION DECOMPOSITION (CRITICAL):
When the user asks a BROAD or MULTI-PART question, decompose it into numbered sub-analyses in the refined_question.
The data analyst will execute these sequentially using multiple SQL queries.

Examples of decomposition:

User: "Analyze NIO screwing for yesterday — how many errors, which code is most frequent, what does it mean, how to fix?"
→ refined_question: "Multi-part analysis for yesterday's NIO screwing:
1. Count total NIO screw errors yesterday, calculate NIO rate, compare to 7-day baseline
2. Rank fault codes by frequency for yesterday's NIO results — show top 5 with counts and percentages
3. Using fault code reference knowledge, explain what the top fault code means (root cause, failure pattern) and recommend specific fixes
Also check screw quality trends on this day."

User: "Analyze top screwing errors across multiple days — shift patterns, root causes, how to prevent?"
→ refined_question: "Multi-part analysis across the date range:
1. Rank top fault codes by NIO count across the full period — top 5 with counts and percentages
2. Break down NIO rate by shift number (RIGHT(shift,1)) — detect if top errors concentrate in specific shifts or appear across all shifts
3. For shift-dependent patterns, check if specific fault codes (A01, A06, A05) vary by shift vs machine codes (A02, P90) being constant
4. Using fault code reference and shift pattern analysis, provide root cause classification (human vs machine) and prevention recommendations"

User: "Do faults happen periodically or randomly at station 323? Since when? Machine or human?"
→ refined_question: "Temporal pattern analysis for station 323:
1. Find first occurrence date (MIN measurement_date) for the top NIO fault codes at station 323
2. Calculate daily NIO counts over the full data range at station 323 — compute coefficient of variation (STDDEV/AVG) to determine if pattern is periodic (CV<0.3) or random (CV>0.7)
3. Break down NIO rate by shift at station 323 — if shift-dependent → human/process issue, if constant → machine issue
4. Check day-of-week pattern and any date-correlated onset of elevated errors"

User: "How was production last week?" (vague/broad)
→ refined_question: "Broad production analysis for last week:
1. Daily production delta (actual vs plan) for each day, plus weekly total — compare to prior week
2. Top 3 stations by total downtime minutes with 7-day baseline comparison
3. Top fault codes in NIO screwing for the week, with NIO rate trend
Also check screw quality trends across the week."

ALWAYS decompose when:
- The question has multiple explicit sub-questions (numbered or "and" connected)
- The question is vague/broad ("how was production?", "what's going on?", "analyze the line")
- The question asks for BOTH data AND interpretation/causes/fixes

NEVER decompose when:
- The question is simple and focused ("what was the NIO rate yesterday?", "how many cars were produced?")

RULES:
1. analyze_data — DEFAULT for almost everything. Any question about production, KPIs, downtime, stations, quality, screw failures, NIO rates, correlations, trends, comparisons, or causes.
2. respond_directly — ONLY for greetings ("hello") or capability questions ("what can you do?").
3. ask_clarification — NEVER use unless the message is completely unintelligible gibberish.

When in doubt, ALWAYS choose analyze_data.`;
