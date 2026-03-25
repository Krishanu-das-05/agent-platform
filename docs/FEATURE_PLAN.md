# FactoryMind — Feature Plan

> **Status**: Planning (no implementation yet)
> **Created**: 2026-02-09
> **Updated**: 2026-02-11 — Restructured into three parts: Experience, Capabilities, and Technical Specification

This document describes what FactoryMind will feel like to use, what each feature does, and how to build it. It is organized so that anyone — product managers, designers, or developers — can read from top to bottom and understand the full picture.

---

## Table of Contents

### Part 1: The Experience
1. [What Is FactoryMind?](#what-is-factorymind)
2. [Screen Layout](#screen-layout)
3. [The Four Pages](#the-four-pages)
   - [Calendar](#calendar-page)
   - [Stations](#stations-page)
   - [Insights](#insights-page)
   - [Compare](#compare-page)
4. [The Context Panel](#the-context-panel)
5. [The AI Investigation Engine](#the-ai-investigation-engine)
6. [Connected Selections](#connected-selections)
7. [End-to-End Journeys](#end-to-end-journeys)
   - [Journey 1: "Why did we miss target on Tuesday?"](#journey-1-why-did-we-miss-target-on-tuesday)
   - [Journey 2: "Station 325 keeps failing — what's going on?"](#journey-2-station-325-keeps-failing--whats-going-on)
   - [Journey 3: "Are we getting better or worse?"](#journey-3-are-we-getting-better-or-worse)
   - [Journey 4: "Explain this in a meeting"](#journey-4-explain-this-in-a-meeting)

### Part 2: Feature Capabilities
8. [What's New: The AI Gets Visual](#whats-new-the-ai-gets-visual)
9. [Structured Response Blocks](#structured-response-blocks)
   - [Metric Cards](#metric-cards)
   - [Bar Charts](#bar-charts)
   - [Line Charts](#line-charts)
   - [Comparison Tables](#comparison-tables)
   - [Waterfall Charts](#waterfall-charts)
   - [Action Buttons](#action-buttons)
10. [Chat-Driven Compare](#chat-driven-compare)
11. [Context-Aware Suggestions](#context-aware-suggestions)
12. [The UI Action System](#the-ui-action-system)

### Part 3: Technical Specification
13. [Phase 0: Data Foundation](#phase-0-data-foundation)
14. [Phase 0 Detailed Specifications](#phase-0-detailed-specifications)
15. [Block Type Schemas & Agent Pipeline](#block-type-schemas--agent-pipeline)
16. [SSE Protocol & Streaming](#sse-protocol--streaming)
17. [File-Level Change Map](#file-level-change-map)
18. [Implementation Sequence](#implementation-sequence)
19. [Open Questions & Risks](#open-questions--risks)

---

# Part 1: The Experience

This section describes what you see and feel when using FactoryMind. No code, no schemas — just the story of how a production manager investigates problems.

---

## What Is FactoryMind?

FactoryMind is a Production Variance Explorer for a car seat manufacturing line. It answers one question every shift manager asks: **"Why did we make fewer seats than planned, and what do we do about it?"**

The app breaks down production losses using OEE (Overall Equipment Effectiveness) — a standard manufacturing framework that decomposes lost output into three buckets: availability (the line was stopped), performance (the line ran slowly), and quality (the line made defective parts).

FactoryMind has **four pages** that tell a story from high level to deep detail, a **context panel** that follows your selections, and an **AI investigation engine** that can query the database, analyze patterns, and explain findings with charts — all through natural conversation.

---

## Screen Layout

Here is how the screen is organized:

```
┌─────────────────────────────────────────────────────────────────────────┐
│  [FactoryMind logo]   Calendar | Stations | Insights | Compare         │
│                        [Planned] [Abnehmer] [Zubringer]    [Search] [AI]│
├──────────────────────────────────────────────┬──────────────────────────┤
│                                              │                         │
│                                              │     Context Panel       │
│                Main Content Area             │     (380-420px)         │
│                                              │                         │
│    (Calendar heatmap, station grid,          │  Shows breakdown for    │
│     insights charts, or compare tables)      │  whatever you selected  │
│                                              │  in the main area.      │
│                                              │                         │
│                                              │  Drill-down tree,       │
│                                              │  hourly distribution,   │
│                                              │  top stations.          │
│                                              │                         │
├──────────────────────────────────────────────┴──────────────────────────┤
│                    Filter bar (when filters are active)                 │
│                  [Day: Nov 28 ×] [Type: Organisation ×] [Clear all]    │
└─────────────────────────────────────────────────────────────────────────┘
```

When the AI panel is open, it slides in from the right edge and overlays on top:

```
┌───────────────────────────────────────────────┬────────────────────────┐
│                                               │  AI Investigation      │
│               Main Content                    │  Engine                │
│               (dimmed backdrop)               │  ─────────────────     │
│                                               │  [Context chips]       │
│                                               │  ┌──────────────────┐ │
│                                               │  │ Your messages    │ │
│                                               │  │ AI responses     │ │
│                                               │  │ (with charts!)   │ │
│                                               │  └──────────────────┘ │
│                                               │  [Ask about your...] │
│                                               │  [Send]              │
└───────────────────────────────────────────────┴────────────────────────┘
```

### Header Elements

The header is sticky at the top and contains:

- **Logo & name** — "FactoryMind" with a factory icon, links back to Calendar
- **Page tabs** — Calendar, Stations, Insights, Compare. The active tab is highlighted with a background pill
- **Filter toggles** — Three toggle buttons that affect all data across every page:
  - **Planned** (default: OFF) — Include/exclude planned stops (scheduled breaks, controlled shutdowns)
  - **Abnehmer** (default: ON) — Include/exclude downstream consumer waits (the next station wasn't ready)
  - **Zubringer** (default: ON) — Include/exclude upstream feeder delays (the previous station didn't deliver)
- **Search** — Search bar (future feature)
- **AI trigger** — A sparkle icon with a pulsing dot. Clicking it opens the AI panel

### Filter Bar

When any filter is active (a day is selected, a station is clicked, etc.), a bar appears below the header showing active filter chips. Each chip has an "×" to remove that filter. If multiple filters are active, a "Clear all" button appears.

---

## The Four Pages

### Calendar Page

**What you see**: A heatmap grid of production days, colored by how far actual production deviated from the plan. Red days missed target badly, green days met or exceeded it. Above the heatmap, preset chips let you jump to "Today," "Yesterday," "Last 7d," or "Last 30d."

**What you can do**:
- **Click a day** → Selects it. The context panel updates to show that day's breakdown. The day filter chip appears in the filter bar.
- **Click a date preset** → Adjusts the date range shown in the heatmap
- **Custom date range** → Open a calendar picker dialog to choose any range

**What it tells you**: "Which days were good and which were bad?" This is the starting point — you spot a red day, click it, and begin investigating.

**Where the context panel helps**: After clicking a day, the context panel shows a donut chart of downtime by type (Organisation, Technik, Kleinausfall, etc.), an hourly distribution bar chart, and a drill-down tree that lets you expand each type into subcategories.

### Stations Page

**What you see**: A visual representation of the production line — stations 320-339 grouped into 5 zones (Fondsitze, Lehnen, Montage, Endmontage, Prüfung). Each station is a card colored by severity: dark red means heavy downtime, light green means running well.

**What you can do**:
- **Click a station card** → Selects it. The main area expands to show that station's detail: a trend chart (actual vs planned over days), a downtime breakdown bar chart, and PLC messages if available
- **Click a zone header** → Filters to just that zone's stations

**What it tells you**: "Which stations are struggling, and what kind of downtime are they experiencing?" After spotting a bad day on the Calendar page, you come here to find which specific stations caused the problem.

**Station detail view**: When a station is selected, you see:
- A trend line chart showing that station's actual vs planned production over recent days
- A horizontal bar chart of downtime types for that station
- Event count and total downtime minutes
- PLC (machine controller) messages if available — these are the raw error messages from the equipment

### Insights Page

**What you see**: An analytical summary with three main components:

1. **Summary cards** — Cards highlighting the key issue and overall performance: delta to plan, top loss category, most affected zone, with severity coloring and action recommendations per type.

2. **Pareto chart** — A bar chart ranking downtime categories from worst to best. This follows the Pareto principle: typically 2-3 categories account for 80% of losses.

3. **Baseline selector** — Toggle between "vs Plan," "vs Yesterday," and "vs Last Week" to change the comparison reference

**What you can do**:
- **Switch baseline** → Changes what the "expected" reference is for all metrics on the page
- **Review action recommendations** → Each downtime type card includes a recommended next step

**What it tells you**: "What's the #1 thing to fix right now?" This page synthesizes all the data into prioritized recommendations.

**No context panel**: This page does not show the context panel — the insights themselves serve that purpose.

### Compare Page

**What you see**: A side-by-side comparison of two time periods. The page has:

1. **Period selectors** — Two date pickers (Period A and Period B) with quick presets: "Today vs Yesterday," "This Week vs Last Week," "This Month vs Last Month"

2. **Summary cards** — Key metrics for each period side by side: actual production, planned, delta, availability. Each metric shows the change (green arrow up = improved, red arrow down = worsened)

3. **Trend overlay** — A line chart with both periods overlaid so you can visually compare daily patterns

4. **"Got Worse" / "Got Better" tables** — Two tables listing which downtime types and stations changed the most between periods. The "Got Worse" rows are highlighted in red tones, "Got Better" in green.

**What you can do**:
- **Pick periods** → Use date pickers or quick presets
- **Click a row** in "Got Worse" → Applies that type/station as a filter, navigating to the relevant page for deeper investigation

**Planned addition**: An "Ask AI" button will be added to "Got Worse" rows (see [Chat-Driven Compare](#chat-driven-compare)), allowing you to open the AI panel with a pre-filled question about why that specific item got worse.

**What it tells you**: "Is the situation improving or deteriorating, and specifically what changed?" This is the accountability page — shift managers use it to explain what happened during their shift compared to the previous one.

**No context panel**: This page does not show the context panel — the comparison tables serve that purpose.

---

## The Context Panel

The context panel is a 380-420px wide right-side panel that appears on the **Calendar** and **Stations** pages. It is a dynamic analysis companion that updates based on your current selection.

### What It Shows

The panel has a three-section layout:

1. **Summary bar** — Total downtime hours, event count, dominant driver, peak window
2. **Breakdown donut** — A donut/stacked chart showing downtime proportions by type, with each segment clickable
3. **Drill-down tree** — A hierarchical tree that you can expand level by level:
   - Level 0: Downtime types (Organisation, Technik, Kleinausfall...)
   - Level 1: Subcategories (Abnehmer, Zubringer, QH-Klein, Nacharbeit...)
   - Level 2: Detailed classifications (rare — most data stops at Level 1)

### How It Responds to Selections

| What you select | What the panel shows |
|-----------------|---------------------|
| A day on the Calendar | Breakdown for that specific day |
| A station on the Stations page | Breakdown for that specific station (within the current date range) |
| A day + a station | Breakdown for that station on that specific day |
| A downtime type filter active | Subcategory breakdown for that type |
| Nothing selected | Overall summary for the current date range |

> **Note**: The context panel only appears on the Calendar and Stations pages. Insights and Compare have their own analytical layouts that serve a similar purpose.

### Drill-Down Behavior

Clicking a segment in the donut or a row in the tree expands it one level deeper. A breadcrumb trail at the top shows where you are: `Organisation > Abnehmer > QH-Klein`. Clicking any breadcrumb level takes you back up.

---

## The AI Investigation Engine

The AI panel is a 450px-wide sliding panel that appears from the right edge of the screen when you click the sparkle icon in the header. It overlays on top of the main content with a dimmed backdrop behind it.

### Current State (text-only)

Today, the AI panel works like a text chat:

1. You open the panel and see a welcome screen with suggestion chips ("What caused the most downtime?", "Which stations need attention?", etc.)
2. You type a question or click a chip
3. The AI shows progress steps as it works: "Loading context..." → "Routing question..." → "Analyzing data..." → "Synthesizing findings..." → "Generating response..."
4. The response appears as **plain markdown text** — paragraphs, bullet points, bold numbers

### What Changes (visual responses)

After the planned features are built, the AI response experience transforms:

1. You ask a question the same way — type or click a chip
2. Progress steps still appear while the AI works
3. The response now contains **a mix of visual blocks**:
   - **Metric cards** at the top — 2-4 key numbers with labels, deltas, and color coding
   - **Charts** in the middle — bar charts for category breakdowns, line charts for trends
   - **Explanation text** — the AI's analysis and recommendations
   - **Action buttons** at the bottom — "View Station 325," "Open Compare View," "Drill into Organisation"

### Context Awareness

The AI panel reads your current selections. If you've clicked a day on the Calendar page and then open the AI, it shows context chips at the top: `Nov 28` `Station 325` `Organisation`. The AI automatically scopes its analysis to match your selections.

### Conversation Threading

Each chat is a "thread." You can:
- Send multiple messages in the same thread (follow-up questions)
- Start a new thread with the "New conversation" button
- The AI remembers what you discussed within a thread

### The AI Pipeline (what happens behind the scenes)

When you send a message, the AI runs through a 6-step pipeline:

```
Your question
    ↓
1. Load Context — Reads the database schema and your active filters
    ↓
2. Router — Decides what kind of question this is (data analysis? general question? comparison?)
    ↓
3. Data Analyst — Writes and runs SQL queries against the real database (up to 3 attempts)
    ↓
4. Synthesizer — Combines the query results into structured findings
    ↓
5. Response Generator — Turns findings into the visual response (text + charts + cards + buttons)
    ↓
6. Summarize — Creates a short title for the conversation thread
```

Each step sends a progress update to the frontend, so you see exactly what the AI is doing.

---

## Connected Selections

A core design principle: **filters persist across pages.** When you click a day on the Calendar page, that day stays selected when you navigate to Stations. When you click a station on the Stations page, that station stays selected when you navigate to Insights.

This creates a **drill-down investigation flow**:

```
Calendar → spot a bad day → click it
    ↓
Stations → see which station caused it → click it  
    ↓
Insights → see the prioritized breakdown for that station on that day
    ↓
Compare → see if this station was also bad last week
```

At any point, you can clear individual filters (click × on a chip) or clear all filters to reset.

The AI panel also inherits these selections — so if you've narrowed down to "November 28, Station 325, Organisation downtime" and then ask the AI "why?", it already knows the full context of your investigation.

---

## End-to-End Journeys

These journeys show how the features work together in realistic investigation scenarios.

### Journey 1: "Why did we miss target on Tuesday?"

**Who**: A shift manager at the morning meeting, reviewing yesterday's numbers.

**Step 1 — Calendar page**: You open FactoryMind and see the heatmap. Tuesday (Nov 28) is bright red — delta of -47 units. You click the day.

**Step 2 — Context panel updates**: The right panel shows a donut chart: Organisation 42%, Kleinausfall 28%, Technik 15%, Other 15%. You can already see Organisation is the main problem.

**Step 3 — Navigate to Stations**: You click the "Stations" tab. The station grid now shows data for Nov 28 only (your day filter is still active). Station 325 is dark red, Station 330 is orange.

**Step 4 — Click Station 325**: The detail view opens. You see a downtime breakdown bar chart: Abnehmer 2.1h, Nacharbeit 0.8h, Fördertechnik 0.4h. A trend line shows Station 325 has been declining over the past 5 days.

**Step 5 — Ask the AI**: You click the sparkle icon. The AI panel slides in, showing context chips: `Nov 28` `Station 325`. You click the suggestion chip "What caused the most downtime?" The AI runs its pipeline and responds:

> **Current state (text-only):**
> "On November 28th, Station 325 experienced 3.3 hours of total downtime across 12 events. The primary driver was Abnehmer (downstream consumer) waits at 2.1 hours, accounting for 64% of this station's downtime..."

> **After visual features are built:**
> [Metric cards: Total Downtime 3.3h | Events: 12 | Top Cause: Abnehmer 64%]
> [Bar chart showing Abnehmer 2.1h, Nacharbeit 0.8h, Fördertechnik 0.4h]
> "Station 325's downtime on Nov 28 was dominated by Abnehmer (downstream consumer) waits — the next station in line wasn't ready to accept output. This is 40% higher than the previous Tuesday."
> [Button: "Compare to last Tuesday"] [Button: "View Insights for Nov 28"]

**Step 6 — Click "Compare to last Tuesday"**: The button navigates you to the Compare page with Period A = Nov 28 and Period B = Nov 21 already set. You see that Abnehmer downtime at Station 325 increased by 1.4 hours between the two Tuesdays.

---

### Journey 2: "Station 325 keeps failing — what's going on?"

**Who**: A maintenance engineer investigating a recurring problem.

**Step 1 — Stations page**: You navigate directly to Stations and click Station 325. Without a day filter, you see the full date range.

**Step 2 — Trend chart**: The trend line shows Station 325's actual production declining over the past 2 weeks. The downtime breakdown shows Technik (technical failures) growing from 10% to 25% of total downtime.

**Step 3 — Ask the AI a trend question**: You open the AI panel and type: "Is Station 325 getting worse over time?"

> **After visual features:**
> [Line chart: Station 325 daily downtime over 14 days, with a clear upward trend]
> [Metric cards: Average Downtime 2.8h/day | Trend: +0.3h/day | Main Growth: Technik +120%]
> "Station 325 has been steadily deteriorating over the past two weeks. Technical failures (Technik) have more than doubled, from 0.5h/day to 1.1h/day. The subcategory 'Fördertechnik' (conveyor technology) accounts for 70% of this increase — suggesting a mechanical issue with the conveyor system."
> [Button: "Compare last 7 days to previous 7 days"]

**Step 4 — Follow-up question**: You type: "What specific times do these failures happen?"

> **After visual features:**
> [Bar chart: Hourly distribution of Technik events, showing a spike at 14:00-15:00]
> "Technical failures at Station 325 cluster between 14:00 and 15:00, which is mid-afternoon shift 2. This pattern is consistent across the past 10 days, suggesting a shift-specific process or warmup issue rather than random equipment failure."
> [Button: "Show events at 14:00 on Nov 28"]

---

### Journey 3: "Are we getting better or worse?"

**Who**: A production director preparing a weekly review.

**Step 1 — Compare page**: You navigate to Compare and click the "This Week vs Last Week" preset. The page loads with two periods compared.

**Step 2 — Summary cards**: You see: Actual production this week 1,240 vs last week 1,310 → delta -70 units. Availability dropped from 82% to 78%. OEE fell from 71% to 67%.

**Step 3 — "Got Worse" table**: The table shows Organisation downtime increased by +2.1h, Kleinausfall increased by +0.8h. Station 325 increased by +1.4h, Station 332 by +0.6h.

**Step 4 — Click "Ask AI" next to Organisation (new feature)**: The AI panel opens with a pre-filled question: "Why did Organisation downtime increase by 2.1 hours between Nov 18-22 and Nov 25-29?"

> **After visual features:**
> [Comparison table: Organisation subcategories, Period A vs Period B]
> [Bar chart: Abnehmer +1.3h, Nacharbeit +0.5h, Bedienen +0.3h]
> "Organisation downtime increased by 2.1 hours this week, primarily due to Abnehmer (downstream consumer) waits growing by 1.3 hours. This was concentrated at Station 325 (0.8h) and Station 328 (0.5h). The Abnehmer increase correlates with the introduction of a new assembly fixture at Station 326 on Nov 25 — the downstream stations may need cycle time adjustments."
> [Button: "Open Compare view for these periods"] [Button: "View Station 325 details"]

---

### Journey 4: "Explain this in a meeting"

**Who**: A team lead who needs quick talking points.

**Step 1 — Open AI, no filters**: You open the AI panel from the Calendar page without selecting anything specific. You type: "Give me a summary of this week's production."

> **After visual features:**
> [Metric cards: Weekly Output 1,240 | Plan 1,380 | Gap -140 | OEE 67%]
> [Line chart: Daily actual vs plan for the 5 weekdays]
> "This week's production fell 10% below plan. Tuesday and Thursday were the worst days, each missing target by more than 40 units. The primary drivers were:
> 1. Organisation downtime — 18.4 hours total (up 2.1h from last week), mainly Abnehmer waits
> 2. Kleinausfall — 12.1 hours (up 0.8h), concentrated at Stations 328-332 (Montage zone)
> 3. Technik — 4.2 hours (stable), but Station 325 shows a rising trend
>
> Recommended focus: Investigate the Abnehmer wait increase at Station 325-326 — this single issue accounts for 30% of the week's gap to plan."
> [Button: "Drill into Abnehmer waits"] [Button: "Compare to last week"]

---

# Part 2: Feature Capabilities

This section describes what each planned feature does, what it looks like, and when it appears. Written in plain language — the [Technical Specification](#part-3-technical-specification) section below has the schemas and code details.

---

## What's New: The AI Gets Visual

### The Problem Today

Right now, the AI copilot and the dashboard are **disconnected experiences**. The dashboard has beautiful interactive charts (heatmaps, bar charts, trend lines). The AI copilot gives text-only answers. When you ask the AI "what caused downtime on Tuesday?", it writes a paragraph. If you want to *see* it, you have to manually navigate to the right page, set the right filters, and find the chart yourself.

### The Solution

Four connected features that merge the AI with the visual dashboard:

| Feature | What It Does | One-Line Summary |
|---------|-------------|-----------------|
| **Structured Response Blocks** | AI responses contain charts, metric cards, and tables — not just text | "The AI shows you, not just tells you" |
| **Chat-Driven Compare** | You can say "compare this week to last week" in the chat and get a visual comparison | "Natural language comparisons" |
| **Context-Aware Suggestions** | The chat offers smart starter questions based on which page you're on and what you've selected | "The AI knows what you're looking at" |
| **UI Action System** | Buttons in AI responses can navigate you to pages and set filters | "The AI guides you to the right place" |

### Before & After

**Before — asking about downtime:**
> You: "What caused the most downtime last Tuesday?"
>
> AI: "On November 28th, the total downtime was 6.2 hours. Organisation was the largest category at 2.8 hours, followed by Kleinausfall at 1.9 hours. Station 325 was the most affected with 3.3 hours total. The primary subcategory was Abnehmer at 2.1 hours..."
>
> *(You read the text, then manually navigate to Stations, select Nov 28, click Station 325, and try to match the numbers)*

**After — same question:**
> You: "What caused the most downtime last Tuesday?"
>
> AI:
> ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
> │ Total       │ │ Worst       │ │ Top Cause   │
> │ 6.2h        │ │ Station 325 │ │ Abnehmer    │
> │ +1.8h vs avg│ │ 3.3h        │ │ 2.1h (34%)  │
> └─────────────┘ └─────────────┘ └─────────────┘
>
> [Bar chart: Organisation 2.8h | Kleinausfall 1.9h | Technik 0.9h | Other 0.6h]
>
> "Organisation was the primary driver on Nov 28, accounting for 45% of total downtime. The Abnehmer subcategory alone (downstream waits) made up 2.1 hours — mostly at Station 325 where the next station couldn't keep pace."
>
> [View Station 325 on Nov 28] [Compare to last Tuesday] [Drill into Organisation]

---

## Structured Response Blocks

When the AI responds, instead of one big paragraph, it assembles a sequence of **blocks** — each block is a distinct visual element. The AI decides which blocks to use based on the question and the data it found.

### Metric Cards

**What they look like**: A horizontal row of 2-4 small cards, each with a label, a big number, and optionally a delta indicator (up/down arrow with color).

**When they appear**: When the AI has key summary numbers to highlight — total downtime, event count, OEE percentage, worst station, etc.

**Example**:
```
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│ Total DT     │  │ Events       │  │ OEE          │
│ 6.2h         │  │ 34           │  │ 67%          │
│ ▲ +1.8h      │  │ ▲ +12        │  │ ▼ -4%        │
│ (negative)   │  │ (negative)   │  │ (negative)   │
└──────────────┘  └──────────────┘  └──────────────┘
```

The delta shows change from a reference (previous day, average, or plan). Color coding: green = good (downtime decreased, OEE increased), red = bad (opposite).

### Bar Charts

**What they look like**: A vertical or horizontal bar chart rendered inside the chat bubble, max height ~250px. Uses the same color palette as the main dashboard charts. Hover tooltips show exact values.

**When they appear**: When the AI has category breakdowns (downtime by type, top stations, classification drill-downs) or top-N rankings.

**Example situations**:
- "What caused the most downtime?" → Bars for each downtime type
- "Which stations had issues?" → Bars for each station
- "Break down Organisation into subcategories" → Bars for each classification_2

### Line Charts

**What they look like**: A time-series line chart with one or more series. X-axis is dates or hours, Y-axis is the metric. Multiple series can overlay (e.g., "this week" vs "last week" or "actual" vs "plan").

**When they appear**: When the AI has trend data over time — daily production over a week, hourly downtime distribution, OEE trend.

**Example situations**:
- "Show me the production trend this month" → Line of daily actual + plan
- "When does downtime peak during the day?" → Bars or line of hourly distribution
- "Compare this week's trend to last week" → Two overlaid lines

### Comparison Tables

**What they look like**: A clean table with three columns: metric name, Period A value, Period B value, and a delta column with color coding (green for improvement, red for worsening). Similar to the existing Compare page tables but embedded in chat.

**When they appear**: When the AI is comparing two time periods, two stations, or two categories.

**Example**:
```
┌──────────────────┬──────────┬──────────┬──────────┐
│ Metric           │ This Week│ Last Week│ Change   │
├──────────────────┼──────────┼──────────┼──────────┤
│ Total Production │ 1,240    │ 1,310    │ ▼ -70    │
│ Total Downtime   │ 18.4h    │ 16.3h    │ ▲ +2.1h  │
│ OEE              │ 67%      │ 71%      │ ▼ -4%    │
│ Availability     │ 78%      │ 82%      │ ▼ -4%    │
└──────────────────┴──────────┴──────────┴──────────┘
```

### Waterfall Charts

**What they look like**: A waterfall/cascade chart showing how losses accumulate. Starts with a "total" bar, then each loss category subtracts from it. Bars are stacked with an invisible base so they appear to cascade downward.

**When they appear**: When the AI explains OEE/GAE loss decomposition — "here's how we went from 100% capacity to 67% OEE."

**Example situations**:
- "Break down the GAE losses for November" → Waterfall showing availability, performance, quality losses
- "Show the loss waterfall for Station 325" → Same but scoped to one station

### Action Buttons

**What they look like**: A row of small buttons at the bottom of the AI response. Each button has a label and optionally an icon. They look like the app's standard outline-variant buttons.

**When they appear**: When the AI's analysis points to a natural next step — viewing a specific station, opening the Compare page with dates pre-set, or drilling into a category.

**What clicking does**: The button sends an instruction to the app — "navigate to the Stations page and select Station 325" or "open Compare with Period A = Nov 25-29 and Period B = Nov 18-22." The app responds immediately, setting filters and navigating.

**Example buttons**:
- "View Station 325 on Nov 28" → Goes to Stations page, sets station + day filter
- "Compare to last Tuesday" → Goes to Compare page, sets both periods
- "Drill into Organisation" → Sets the downtime type filter, opens context panel drill-down
- "Open full Compare view" → Navigates to Compare page

---

## Chat-Driven Compare

### What It Is

Today, comparing two time periods requires:
1. Navigate to the Compare page
2. Pick Period A dates
3. Pick Period B dates
4. Read the results

With chat-driven compare, you can say **"compare this week to last week"** in the AI chat, and the AI:
1. Figures out the actual date ranges
2. Runs comparison queries
3. Shows a comparison table and trend overlay chart in the chat
4. Offers an "Open full Compare view" button if you want the full-page experience

### Three Scenarios

**Scenario A — Full comparison from chat**:
> You: "Compare this week to last week"
> AI: [Comparison table] [Trend overlay chart] [Text analysis of key changes] [Open Compare view button]

**Scenario B — Focused comparison**:
> You: "How does Station 330 this week compare to last week?"
> AI: [Metric cards for Station 330 both periods] [Bar chart of what changed] [Text root cause analysis]

**Scenario C — Compare page triggers chat**:
> You're on the Compare page and see "Technik +1.2h" in the "Got Worse" list. You click the new "Ask AI" button next to it.
> AI panel opens with pre-filled question: "Why did Technik downtime increase by 1.2 hours?"
> AI investigates and responds with structured blocks.

---

## Context-Aware Suggestions

### What It Is

When the AI panel is empty (no messages yet), it shows clickable suggestion chips instead of a blank screen. Today, these suggestions are static: "What caused the most downtime?", "Which stations need attention?", etc.

With context-aware suggestions, the chips **change based on where you are and what you've selected**:

| Your Current State | Suggestions You See |
|-------------------|-------------------|
| Calendar page, Nov 28 selected | "What drove the delta on Nov 28?" · "Compare Nov 28 to the day before" |
| Stations page, Station 325 selected | "Why is Station 325 underperforming?" · "Show Station 325 downtime breakdown" |
| Compare page with periods set | "Summarize the key differences" · "What types got significantly worse?" |
| Insights page, no specific filter | "What's the top root cause this period?" · "Which stations should we investigate first?" |
| No context at all | "What's the overall production status?" · "Which day had the worst performance?" · "Show this week's downtime trend" |

### How It Works

The suggestions are generated entirely in the frontend — no AI call needed. A simple rules engine looks at the current page (from the URL) and the current filter state (from VarianceContext) and produces 2-3 relevant question strings. Clicking a chip auto-submits it as a message.

---

## The UI Action System

### What It Is

UI actions are the "glue" that connects the AI chat to the rest of the app. When the AI includes action buttons in its response, each button carries an instruction:

| Action Type | What It Does | Example |
|------------|-------------|---------|
| **Navigate** | Goes to a page | "Open Compare view" → navigates to `/compare` |
| **Set Filters** | Applies filter selections | Selects a day, station, type, or hour in the app's filter state |
| **Set Compare** | Configures the Compare page | Sets Period A and Period B dates, then navigates to Compare |
| **Navigate + Filter** | Both at once | "View Station 325 on Nov 28" → goes to Stations page with both filters set |

### The Flow

1. The AI generates a response with action buttons (the response generator decides which buttons are relevant)
2. Each button is rendered as a clickable element in the chat
3. When you click a button, the app immediately:
   - Sets any specified filters in the global state
   - Navigates to the specified page
   - The page loads with the filters pre-applied
4. The AI panel stays open (unless you close it), so you can continue the conversation with the new context

### Why This Matters

Without UI actions, the AI can only *tell* you where to look: "Check Station 325 on November 28th." You have to manually navigate there. With UI actions, the AI can *take you there* with one click — setting up exactly the right view for further investigation.

---

# Part 3: Technical Specification

Everything below is implementation detail for developers. It covers the data foundation, schemas, agent pipeline changes, streaming protocol, file maps, and build sequence.

---

## Phase 0: Data Foundation

> **Goal**: Make the AI agent deeply understand the manufacturing domain — units, vocabulary, data relationships, filter semantics, and query patterns — so that every SQL query it writes produces accurate, meaningful results that can be confidently rendered as charts.

### Why This Comes First

The AI's value depends on two things working together:

1. **Data accuracy** — The agent writes SQL that fetches the right numbers with the right units and the right filters
2. **Visual rendering** — The response is presented as charts and cards instead of text

Beautiful charts with wrong data are worse than ugly text with right data. Phase 0 ensures the data is right before we build the charts.

### Philosophy: Semantic Data Dictionary vs Denormalization

Two approaches to making an AI agent produce accurate SQL:

**Approach A: Denormalized Views** — Pre-aggregate data into materialized views. The agent queries simpler structures.

**Approach B: Semantic Data Dictionary** — Keep the raw tables, but give the agent a rich context document explaining what every column means, how tables relate, what units are used, what the German terms mean, and what SQL patterns work best.

**We choose Approach B**, because:

1. **Flexibility** — Users ask unexpected questions. A denormalized view locks us into anticipated aggregations. Raw tables + domain knowledge lets the agent write custom queries for any question.
2. **Maintainability** — No materialized views to refresh, no migration complexity. The semantic dictionary is a text document embedded in the agent's context.
3. **Iteration speed** — When the agent gets a query wrong, we fix the dictionary (a prompt change), not a database migration.
4. **Accuracy** — The agent needs to understand *why* columns exist and *what they mean*, not just have simpler tables.

The only exception: we may add 1-2 targeted indexes if query performance becomes a bottleneck. No new tables or views.

---

## Phase 0 Detailed Specifications

### Data Audit Findings

A thorough investigation of the production database revealed critical gaps between what the data contains and what the agent currently understands.

#### Finding 1: `downtime_duration` is in MINUTES, not seconds

**Evidence**: Comparing `downtime_duration` values against computed wall-clock time from timestamps:

| downtime_duration | Wall-clock seconds (end - start) | Ratio |
|---|---|---|
| 35 | 2,098 | 60.0x |
| 30 | 1,798 | 59.9x |
| 15 | 898 | 59.9x |
| 10 | 598 | 59.8x |

The ratio is consistently ~60x, proving `downtime_duration` is in **minutes** (wall-clock seconds / 60 ≈ downtime_duration).

**Impact**: Any query that does `SUM(downtime_duration) / 60` to "convert from seconds to minutes" is actually converting from minutes to hours. This could cause 60x errors in reported values.

#### Finding 2: KPI `losses_total` is NOT raw downtime minutes

**Evidence**: For 2025-11-28 shift 2:

| Metric | Value |
|---|---|
| `losses_total` (KPI table) | 16.3 |
| `SUM(downtime_duration)` (downtime events) | 155 minutes |
| `SUM(downtime_duration) / 60` | 2.6 hours |

`losses_total` = 16.3 cannot be minutes (doesn't match 155) or hours (doesn't match 2.6). The KPI loss columns use a **derived unit** — likely "equivalent lost cars" or a throughput-weighted metric.

**Impact**: The agent must NEVER treat KPI loss values as minutes or hours. It must NEVER join KPI loss columns with downtime event durations for arithmetic. These are **two different measurement systems**.

**Safe usage rules**:
- Use KPI table for: shift-level production targets (actual vs plan), OEE, availability percentages, and relative comparisons
- Use downtime_events for: absolute durations in minutes, classification breakdowns, station-level analysis, time-of-day patterns
- NEVER: `SELECT k.losses_total - SUM(d.downtime_duration) ...` — incompatible units

#### Finding 3: Single production line (`kpi_name = 'FW4SFFW4'`)

All data belongs to a single production line. The agent must always include `WHERE kpi_name = 'FW4SFFW4'` on both tables — it's a constant, not something to discover.

#### Finding 4: Data range mismatch between tables

| Table | Date Range | Row Count | Days |
|---|---|---|---|
| `kpi_shift_indicators` | 2022-02-11 → 2025-12-08 | 3,121 | ~1,397 unique days |
| `downtime_events` | 2025-07-24 → 2025-12-03 | 11,392 | ~95 unique days |

**Overlap window**: Only **2025-07-24 to 2025-12-03** (~95 days) has both KPI and downtime data. The agent must warn users when questions fall outside the downtime range.

#### Finding 5: `gae_waterfall` maps to UI filter toggles

| `gae_waterfall` value | UI Toggle | Default State | Events |
|---|---|---|---|
| `Pause` | "Planned" toggle | OFF (excluded) | 1,146 |
| `Abnehmer` | "Abnehmer" toggle | ON (included) | 4,097 |
| `Zubringer` | "Zubringer" toggle | ON (included) | 1,785 |
| `Organisation` | (always included) | — | 1,814 |
| `Kleinausfall` | (always included) | — | 2,396 |
| `Technik` | (always included) | — | 55 |
| `Unbekannt` | (always included) | — | 65 |
| `Freie Kapazität` | (always included) | — | 30 |

The `controlled_downtime = true` flag corresponds exactly to `downtime_type = 'StillstandGesteuert'` and `gae_waterfall = 'Pause'`.

The backend filter SQL:
```sql
-- Planned toggle OFF (default): exclude planned stops
WHERE downtime_type != 'StillstandGesteuert'

-- Abnehmer toggle OFF: exclude Abnehmer
WHERE (classification_2 IS NULL OR classification_2 != 'Abnehmer')

-- Zubringer toggle OFF: exclude Zubringer
WHERE (classification_2 IS NULL OR classification_2 != 'Zubringer')
```

#### Finding 6: Classification hierarchy is shallow in practice

| Level | Non-null rate | Example values |
|---|---|---|
| `downtime_type` (L1) | 100% | Organisation, Kleinausfall, StillstandGesteuert, Unbekannt, Technik |
| `classification_1` (transitional) | ~68% | Same values as downtime_type in most cases |
| `classification_2` (L2) | ~52% | Abnehmer, QH-Klein, Zubringer, Nacharbeit, Fördertechnik |
| `classification_3` (L3) | ~1% | PQD / VPD niO (rare) |
| `classification_4` (L4) | ~0% | Mostly null |

The agent should drill to `classification_2` for detail but not attempt L3/L4 — they'll return mostly nulls.

#### Finding 7: The "lost cars" metric

The frontend calculates "lost cars" using: `lostCars = downtimeDuration (minutes) × throughput (cars/minute)` where throughput is derived from KPI plan values, with default fallback 0.5 cars/minute.

The agent does NOT have access to this calculation in SQL. If asked about "lost cars", it should explain the formula and approximate.

#### Finding 8: Station semantics

- Valid stations: `320–339` (20 stations across 6 zones)
- `production_station` values outside this range (or NULL/empty) = `NO_STATION` ("Unassigned")
- `production_station` is TEXT, not INTEGER

| Station Range | Zone (German) | Zone (English) |
|---|---|---|
| 320–323 | Fondsitze | Rear Seats |
| 324–327 | Lehnen | Backrests |
| 328–332 | Montage | Assembly |
| 333–336 | Endmontage | Final Assembly |
| 337–339 | Prüfung | Testing/QC |
| NO_STATION | Nicht zugeordnet | Unassigned |

### The Semantic Data Dictionary

This is the core deliverable of Phase 0. It's a structured text document that `load-context.ts` builds and injects into the agent's system context alongside the raw schema.

The dictionary has 7 sections:

#### Section 1: Unit Definitions

```
UNIT DEFINITIONS — Read these before writing ANY query.

downtime_events.downtime_duration:
  Unit: MINUTES
  Meaning: Elapsed time of the downtime event
  Common operations:
    - Total downtime: SUM(downtime_duration)  → result is in MINUTES
    - Average event: AVG(downtime_duration)    → result is in MINUTES
    - Convert to hours: SUM(downtime_duration) / 60.0
  WARNING: This is NOT seconds. Do NOT divide by 60 to "convert to minutes" — it already IS minutes.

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
```

#### Section 2: Domain Vocabulary (German → English)

```
GERMAN MANUFACTURING VOCABULARY — The data uses German terms throughout.

Downtime Types (downtime_type / gae_waterfall):
  Organisation       → Organizational downtime (process, scheduling, coordination issues)
  Kleinausfall        → Small failure / micro-stop (brief equipment hiccups, usually < 5 min)
  StillstandGesteuert → Planned/controlled stop (scheduled pauses, breaks)
  Technik             → Technical failure (mechanical/electrical equipment breakdown)
  Unbekannt           → Unknown cause
  Qualität/Materialversorgung → Quality / material supply issue

GAE Waterfall Categories (gae_waterfall — used for loss decomposition charts):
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

Zone Names (station groups):
  Fondsitze     → Rear Seats (stations 320–323)
  Lehnen        → Backrests (stations 324–327)
  Montage       → Assembly (stations 328–332)
  Endmontage    → Final Assembly (stations 333–336)
  Prüfung       → Testing/QC (stations 337–339)
```

#### Section 3: Constants and Filters

```
CONSTANTS AND DEFAULT FILTERS

Always include:
  WHERE kpi_name = 'FW4SFFW4'      -- single production line, always filter
  AND shift != 0                    -- kpi_shift_indicators: exclude non-production
  AND shift_number != 0             -- downtime_events: exclude non-production

Default exclusions (unless user explicitly asks to include):
  AND downtime_type != 'StillstandGesteuert'  -- exclude planned stops (UI toggle default: OFF)

Filter toggle mapping (when user context includes filter states):
  includePlanned=false  → AND downtime_type != 'StillstandGesteuert'
  includeAbnehmer=false → AND (classification_2 IS NULL OR classification_2 != 'Abnehmer')
  includeZubringer=false → AND (classification_2 IS NULL OR classification_2 != 'Zubringer')

Station range:
  Valid stations: '320' to '339' (TEXT type, compare as strings)
  Anything outside this range = 'Unassigned' / NO_STATION
```

#### Section 4: Table Relationships

```
TABLE RELATIONSHIPS

kpi_shift_indicators and downtime_events share:
  - production_day (date)
  - kpi_name (always 'FW4SFFW4')
  - shift concept: kpi uses 'shift', downtime uses 'shift_number' (same values: 1,2,3)

SAFE JOIN (with caution):
  JOIN ON production_day = production_day AND shift = shift_number AND kpi_name = kpi_name
  But: only 95 days of overlap (July-Dec 2025). KPI data exists from 2022.

UNSAFE OPERATIONS:
  - NEVER compare losses_total with SUM(downtime_duration) — different units
  - NEVER assume downtime_events has data before July 2025

RECOMMENDED PATTERN for combined queries:
  Use subqueries or CTEs, not direct JOINs:
  WITH downtime_summary AS (
    SELECT production_day, shift_number, SUM(downtime_duration) as total_minutes, ...
    FROM downtime_events WHERE ...
    GROUP BY production_day, shift_number
  )
  SELECT k.*, d.total_minutes
  FROM kpi_shift_indicators k
  LEFT JOIN downtime_summary d ON k.production_day = d.production_day AND k.shift = d.shift_number
```

#### Section 5: Derived Metrics

```
DERIVED METRICS (computed from raw data)

Lost Cars (approximate):
  = SUM(downtime_duration) / 60.0 * 0.5
  Where 0.5 cars/minute is an approximate throughput
  The frontend uses shift-specific throughput from KPI plan values
  The agent should note the approximation when reporting this metric

Downtime Share (%):
  = 100.0 * SUM(downtime_duration for category) / SUM(downtime_duration total)
  Always use the same WHERE clause for numerator and denominator

OEE (Overall Equipment Effectiveness):
  Already stored in kpi_shift_indicators.oee
  Components: availability × performance × quality
  Also stored as availability_percent, performance_percent, quality_percent (0-1 scale, multiply by 100)
```

#### Section 6: Classification Hierarchy Guidance

```
CLASSIFICATION HIERARCHY

Level 0 (always populated): downtime_type
  → Use for: top-level category breakdowns, filtering, pareto charts

Level 1 (52% populated): classification_2
  → Use for: drill-down within a category, subcategory analysis
  → Key values: Abnehmer, Zubringer, QH-Klein, Nacharbeit, Fördertechnik

Level 2 (1% populated): classification_3
  → Almost never useful. Only use if explicitly asked.

Level 3 (0% populated): classification_4
  → Never use. Will return all NULLs.

DRILL-DOWN PATTERN:
  First query: GROUP BY downtime_type (always works)
  Follow-up:  GROUP BY classification_2 WHERE downtime_type = 'Organisation' (when asked to drill deeper)
  Never go to classification_3 or classification_4 unless specifically requested
```

#### Section 7: Common Mistakes

```
COMMON MISTAKES TO AVOID

1. Wrong unit conversion:
   BAD:  SUM(downtime_duration) / 60    -- this converts minutes to HOURS, not seconds to minutes
   GOOD: SUM(downtime_duration)          -- already in minutes
   GOOD: SUM(downtime_duration) / 60.0   -- when you explicitly want hours

2. Missing kpi_name filter:
   BAD:  SELECT * FROM downtime_events WHERE production_day = '2025-11-28'
   GOOD: SELECT * FROM downtime_events WHERE kpi_name = 'FW4SFFW4' AND production_day = '2025-11-28'

3. Including shift 0:
   BAD:  SELECT AVG(CAST(oee AS NUMERIC)) FROM kpi_shift_indicators WHERE production_day = '2025-11-28'
   GOOD: SELECT AVG(CAST(oee AS NUMERIC)) FROM kpi_shift_indicators WHERE production_day = '2025-11-28' AND shift != 0

4. Mixing measurement systems:
   BAD:  SELECT k.losses_total - SUM(d.downtime_duration) ...
   GOOD: Query each table separately and report findings independently

5. Deep classification drill-down:
   BAD:  GROUP BY classification_3    -- returns mostly NULLs
   GOOD: GROUP BY classification_2    -- 52% populated, meaningful categories

6. Station type mismatch:
   BAD:  WHERE production_station = 325    -- integer comparison on text column
   GOOD: WHERE production_station = '325'   -- text comparison

7. Querying downtime before July 2025:
   BAD:  "No downtime events found for March 2025" (misleading)
   GOOD: "Downtime event data is only available from July 2025. For March 2025, I can show KPI-level metrics instead."

8. Forgetting to cast KPI columns:
   BAD:  SELECT actual + plan FROM kpi_shift_indicators    -- text concatenation!
   GOOD: SELECT CAST(actual AS NUMERIC) + CAST(plan AS NUMERIC) FROM kpi_shift_indicators
```

### Query Pattern Library

These are pre-validated SQL patterns for the most common questions. The agent should use these as templates rather than writing queries from scratch.

**Default filters applied in ALL patterns** (unless the user explicitly asks to include them):
- `WHERE kpi_name = 'FW4SFFW4'` — always, on both tables
- `AND shift != 0` / `AND shift_number != 0` — always exclude non-production shifts
- `AND downtime_type != 'StillstandGesteuert'` — exclude planned stops (matches "Planned" toggle default OFF)

#### Pattern 1: Daily Production Summary

```sql
-- "How did production go on [date]?"
-- "What's the delta for [date]?"
SELECT
  production_day,
  shift,
  CAST(actual AS NUMERIC) as actual,
  CAST(plan AS NUMERIC) as plan,
  CAST(delta AS NUMERIC) as delta,
  CAST(oee AS NUMERIC) as oee,
  CAST(availability AS NUMERIC) as availability,
  CAST(losses_total AS NUMERIC) as losses_total
FROM kpi_shift_indicators
WHERE kpi_name = 'FW4SFFW4'
  AND production_day = '2025-11-28'
  AND shift != 0
ORDER BY shift;
```

#### Pattern 2: Top Downtime Causes (by type)

```sql
-- "What caused the most downtime on [date]?"
-- "What were the top downtime types?"
SELECT
  downtime_type,
  COUNT(*) as event_count,
  SUM(downtime_duration) as total_minutes,
  ROUND(SUM(downtime_duration) / 60.0, 1) as total_hours,
  ROUND(100.0 * SUM(downtime_duration) / NULLIF((SELECT SUM(downtime_duration) FROM downtime_events WHERE kpi_name = 'FW4SFFW4' AND production_day = '2025-11-28' AND shift_number != 0 AND downtime_type != 'StillstandGesteuert'), 0), 1) as pct_of_total
FROM downtime_events
WHERE kpi_name = 'FW4SFFW4'
  AND production_day = '2025-11-28'
  AND shift_number != 0
  AND downtime_type != 'StillstandGesteuert'  -- exclude planned stops (default)
GROUP BY downtime_type
ORDER BY total_minutes DESC;
```

#### Pattern 3: Station-Level Breakdown

```sql
-- "Which station had the most downtime?"
-- "Show downtime by station"
SELECT
  CASE
    WHEN production_station BETWEEN '320' AND '339' THEN production_station
    ELSE 'Unassigned'
  END as station,
  COUNT(*) as event_count,
  SUM(downtime_duration) as total_minutes,
  ROUND(SUM(downtime_duration) / 60.0, 1) as total_hours
FROM downtime_events
WHERE kpi_name = 'FW4SFFW4'
  AND production_day >= '2025-11-01' AND production_day <= '2025-11-30'
  AND shift_number != 0
  AND downtime_type != 'StillstandGesteuert'
GROUP BY 1
ORDER BY total_minutes DESC;
```

#### Pattern 4: Classification Drill-Down

```sql
-- "What's causing Organisation downtime?"
-- "Break down [type] into subcategories"
SELECT
  classification_2,
  COUNT(*) as event_count,
  SUM(downtime_duration) as total_minutes,
  ROUND(SUM(downtime_duration) / 60.0, 1) as total_hours
FROM downtime_events
WHERE kpi_name = 'FW4SFFW4'
  AND production_day >= '2025-11-01' AND production_day <= '2025-11-30'
  AND shift_number != 0
  AND downtime_type = 'Organisation'
  AND classification_2 IS NOT NULL
GROUP BY classification_2
ORDER BY total_minutes DESC;
```

#### Pattern 5: Trend Over Days

```sql
-- "Show the downtime trend this month"
-- "How has production changed over the last 2 weeks?"
SELECT
  production_day,
  SUM(CAST(actual AS NUMERIC)) as total_actual,
  SUM(CAST(plan AS NUMERIC)) as total_plan,
  SUM(CAST(delta AS NUMERIC)) as total_delta,
  ROUND(AVG(CAST(oee AS NUMERIC)), 1) as avg_oee
FROM kpi_shift_indicators
WHERE kpi_name = 'FW4SFFW4'
  AND production_day >= '2025-11-01' AND production_day <= '2025-11-30'
  AND shift != 0
GROUP BY production_day
ORDER BY production_day;
```

#### Pattern 6: Period Comparison

```sql
-- "Compare this week to last week"
-- "How does November compare to October?"
WITH period_a AS (
  SELECT
    SUM(CAST(actual AS NUMERIC)) as actual,
    SUM(CAST(plan AS NUMERIC)) as plan,
    SUM(CAST(delta AS NUMERIC)) as delta,
    ROUND(AVG(CAST(oee AS NUMERIC)), 1) as avg_oee,
    COUNT(DISTINCT production_day) as days
  FROM kpi_shift_indicators
  WHERE kpi_name = 'FW4SFFW4' AND shift != 0
    AND production_day >= '2025-11-24' AND production_day <= '2025-11-28'
),
period_b AS (
  SELECT
    SUM(CAST(actual AS NUMERIC)) as actual,
    SUM(CAST(plan AS NUMERIC)) as plan,
    SUM(CAST(delta AS NUMERIC)) as delta,
    ROUND(AVG(CAST(oee AS NUMERIC)), 1) as avg_oee,
    COUNT(DISTINCT production_day) as days
  FROM kpi_shift_indicators
  WHERE kpi_name = 'FW4SFFW4' AND shift != 0
    AND production_day >= '2025-11-17' AND production_day <= '2025-11-21'
)
SELECT
  'Period A' as period, actual, plan, delta, avg_oee, days FROM period_a
UNION ALL
SELECT
  'Period B', actual, plan, delta, avg_oee, days FROM period_b;
```

#### Pattern 7: Downtime Comparison Between Periods

```sql
-- "What downtime types got worse this week vs last week?"
WITH period_a AS (
  SELECT downtime_type, SUM(downtime_duration) as minutes
  FROM downtime_events
  WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0 AND downtime_type != 'StillstandGesteuert'
    AND production_day >= '2025-11-24' AND production_day <= '2025-11-28'
  GROUP BY downtime_type
),
period_b AS (
  SELECT downtime_type, SUM(downtime_duration) as minutes
  FROM downtime_events
  WHERE kpi_name = 'FW4SFFW4' AND shift_number != 0 AND downtime_type != 'StillstandGesteuert'
    AND production_day >= '2025-11-17' AND production_day <= '2025-11-21'
  GROUP BY downtime_type
)
SELECT
  COALESCE(a.downtime_type, b.downtime_type) as downtime_type,
  COALESCE(a.minutes, 0) as period_a_minutes,
  COALESCE(b.minutes, 0) as period_b_minutes,
  COALESCE(a.minutes, 0) - COALESCE(b.minutes, 0) as delta_minutes
FROM period_a a
FULL OUTER JOIN period_b b ON a.downtime_type = b.downtime_type
ORDER BY delta_minutes DESC;
```

#### Pattern 8: Hourly Distribution

```sql
-- "When do most downtimes happen during the day?"
-- "What's the peak downtime hour?"
SELECT
  EXTRACT(HOUR FROM downtime_start) as hour,
  COUNT(*) as event_count,
  SUM(downtime_duration) as total_minutes
FROM downtime_events
WHERE kpi_name = 'FW4SFFW4'
  AND production_day = '2025-11-28'
  AND shift_number != 0
  AND downtime_type != 'StillstandGesteuert'
  AND downtime_start IS NOT NULL
GROUP BY 1
ORDER BY 1;
```

#### Pattern 9: GAE Waterfall Breakdown

```sql
-- "Show the OEE loss waterfall"
-- "What's the GAE breakdown?"
SELECT
  gae_waterfall,
  COUNT(*) as event_count,
  SUM(downtime_duration) as total_minutes,
  ROUND(SUM(downtime_duration) / 60.0, 1) as total_hours
FROM downtime_events
WHERE kpi_name = 'FW4SFFW4'
  AND production_day >= '2025-11-01' AND production_day <= '2025-11-30'
  AND shift_number != 0
  AND downtime_type != 'StillstandGesteuert'
GROUP BY gae_waterfall
ORDER BY total_minutes DESC;
```

#### Pattern 10: KPI + Downtime Combined View (Safe Join)

```sql
-- "Show production with downtime context for [date]"
-- "Give me the full picture for [date]"
SELECT
  k.production_day,
  k.shift,
  CAST(k.actual AS NUMERIC) as actual,
  CAST(k.plan AS NUMERIC) as plan,
  CAST(k.delta AS NUMERIC) as delta,
  CAST(k.oee AS NUMERIC) as oee,
  COALESCE(d.event_count, 0) as downtime_events,
  COALESCE(d.total_minutes, 0) as downtime_minutes,
  COALESCE(d.top_type, 'None') as top_downtime_type
FROM kpi_shift_indicators k
LEFT JOIN (
  SELECT
    production_day, shift_number,
    COUNT(*) as event_count,
    SUM(downtime_duration) as total_minutes,
    (SELECT de2.downtime_type FROM downtime_events de2
     WHERE de2.production_day = de.production_day AND de2.shift_number = de.shift_number
       AND de2.kpi_name = 'FW4SFFW4' AND de2.shift_number != 0 AND de2.downtime_type != 'StillstandGesteuert'
     GROUP BY de2.downtime_type ORDER BY SUM(de2.downtime_duration) DESC LIMIT 1
    ) as top_type
  FROM downtime_events de
  WHERE de.kpi_name = 'FW4SFFW4'
    AND de.shift_number != 0
    AND de.downtime_type != 'StillstandGesteuert'
  GROUP BY de.production_day, de.shift_number
) d ON k.production_day = d.production_day AND k.shift = d.shift_number
WHERE k.kpi_name = 'FW4SFFW4'
  AND k.production_day = '2025-11-28'
  AND k.shift != 0
ORDER BY k.shift;
```

### Enhanced Agent Prompt Specification

The data analyst's system prompt (`ANALYST_SYSTEM_PROMPT` in `data-analyst.ts`) must be rewritten from a generic SQL assistant to a **domain-expert manufacturing analyst**:

```
You are a senior manufacturing data analyst for a car seat production line (FW4SFFW4).
You analyze production KPIs and downtime events using PostgreSQL queries.

DATABASE CONTEXT:
- kpi_shift_indicators: One row per shift per day. Contains production targets (actual/plan/delta),
  OEE, availability, and loss category columns. The losses_* columns use a DERIVED unit —
  they are NOT minutes or hours.
- downtime_events: Individual downtime events with timestamps, classification hierarchy, and duration.
  downtime_duration is in MINUTES.

CRITICAL RULES:
1. ALWAYS include WHERE kpi_name = 'FW4SFFW4' on both tables
2. ALWAYS exclude shift 0 (no production) unless specifically asked: AND shift != 0
3. downtime_duration is MINUTES — do NOT divide by 60 to "convert to minutes"
   → SUM(downtime_duration) = total minutes
   → SUM(downtime_duration) / 60.0 = total hours
4. NEVER compare or combine KPI losses_* columns with downtime_duration — different units
5. Cast numeric KPI columns: CAST(actual AS NUMERIC), CAST(oee AS NUMERIC), etc.
6. Downtime data only exists from 2025-07-24 to 2025-12-03. KPI data from 2022 onwards.
7. production_station is TEXT — compare as '325' not 325
8. Default: exclude planned stops (downtime_type != 'StillstandGesteuert')
9. For drill-downs, use classification_2 (52% populated). Don't go deeper — classification_3/4 are mostly NULL.
10. Use GROUP BY with SUM(downtime_duration) for "how much", COUNT(*) for "how many events"

FILTER CONTEXT:
When user context includes filter states, apply the same SQL the frontend uses:
- includePlanned=false → AND downtime_type != 'StillstandGesteuert'
- includeAbnehmer=false → AND (classification_2 IS NULL OR classification_2 != 'Abnehmer')
- includeZubringer=false → AND (classification_2 IS NULL OR classification_2 != 'Zubringer')

QUERY STRATEGY:
- Be efficient: you have a maximum of 3 tool calls
- Start with the most relevant aggregation for the question
- Use a follow-up query only if the first result needs clarification or the user asks for detail
- Always reference specific numbers from your query results in your summary
- If a date range has no downtime data (before July 2025), say so and provide KPI-only analysis
```

### Schema Context Enrichment (load-context.ts)

The `buildSchemaContext()` function must be expanded to include the full semantic data dictionary.

**Current structure:**
```
## Database Schema
### kpi_shift_indicators (3121 rows)
| Column | Type | Nullable |
...
### Key Enumeration Values
- downtime_types: ...
### Important Notes
- downtime_duration is in minutes
- ... (5 generic hints)
```

**New structure** (in order):
1. Table schemas (keep current)
2. Unit definitions (Section 1)
3. Domain vocabulary (key terms only)
4. Constants and filter rules (Section 3)
5. Table relationships (Section 4)
6. Classification hierarchy guidance (Section 6)
7. Common mistakes (Section 7)
8. Query patterns (condensed to 2-3 lines each)

**Token budget**: Increase `schemaContextMaxTokens` from 6,000 to 12,000. The data analyst model (gpt-5) has a large context window — 12K is negligible.

**Implementation**: The semantic dictionary is a **hardcoded constant string** in `load-context.ts` (domain knowledge, not queried data). Dynamic parts (row counts, date ranges) continue to be queried.

```typescript
const SEMANTIC_DICTIONARY = `
UNIT DEFINITIONS:
...
DOMAIN VOCABULARY:
...
CONSTANTS AND FILTERS:
...
`;

async function buildSchemaContext(): Promise<string> {
  // ... existing dynamic schema building ...
  context += `\n${SEMANTIC_DICTIONARY}\n`;

  // Add dynamically-computed data boundaries
  const dateRanges = await client.query(`
    SELECT 'kpi' as source, MIN(production_day) as min_date, MAX(production_day) as max_date FROM kpi_shift_indicators
    UNION ALL
    SELECT 'downtime', MIN(production_day), MAX(production_day) FROM downtime_events
  `);
  context += `\nDATA BOUNDARIES:\n`;
  for (const row of dateRanges.rows) {
    context += `- ${row.source}: ${row.min_date} to ${row.max_date}\n`;
  }

  return context;
}
```

### Bridge to Chart Rendering

The data foundation connects to the structured blocks through this chain:

```
User Question
    ↓
Agent receives semantic dictionary (Phase 0)
    ↓
Data analyst writes accurate SQL with correct units (Phase 0)
    ↓
Query results include properly-labeled columns (Phase 0)
    ↓
Response generator sees raw data + semantic context (Phase 0 + Phase 2)
    ↓
Response generator decides chart type and formats data (Phase 2)
    ↓
Frontend renders chart with correct labels and units (Phase 3)
```

**Why Phase 0 must come first**: If the agent writes SQL with wrong units (e.g., dividing minutes by 60 thinking they're seconds), the response generator will build a chart with data that's 60x too small. The chart will render beautifully — but with wrong numbers.

**How Phase 0 enables better chart data**:
1. Correct units → Chart Y-axis labels are accurate
2. Column aliases in query patterns → `total_minutes`, `total_hours`, `event_count` tell the response generator what unit each column is in
3. Classification hierarchy knowledge → The agent knows to GROUP BY `classification_2` for meaningful detail
4. Filter awareness → Charts reflect the same filtering the user sees in the dashboard

**Chart data formatting conventions** (enforced by the response generator prompt in Phase 2):

| Query result column | Chart usage | Unit in chart |
|---|---|---|
| `total_minutes` | Bar/line chart Y values | "min" in axis label |
| `total_hours` | Bar/line chart Y values | "h" in axis label |
| `event_count` | Metric card or secondary axis | "events" label |
| `production_day` | X axis for time-series | Date format |
| `downtime_type` | X axis for category charts | German label (translated) |
| `pct_of_total` | Metric card delta or pie chart | "%" suffix |

### Phase 0 Success Metrics

After Phase 0 implementation, test with these 10 questions and verify:

1. "What caused the most downtime last Tuesday?" → Correct minutes, excludes planned stops
2. "Show me station breakdown for November" → Groups by station correctly, text station IDs
3. "Compare last week to the week before" → Uses CTE pattern, correct date ranges
4. "Why did Organisation downtime increase?" → Drills into classification_2, not classification_3
5. "What's the OEE trend this month?" → Uses KPI table, casts to numeric, excludes shift 0
6. "Show production losses for March 2025" → Warns that downtime data isn't available, provides KPI-only answer
7. "How does Station 325 compare to Station 330?" → Uses text comparison for station IDs
8. "What is Abnehmer downtime?" → Explains the German term, provides data
9. "Show me the full picture for November 28" → Uses safe join pattern, correct units on both tables
10. "How many cars did we lose to Kleinausfall?" → Approximates using downtime × 0.5 throughput

---

## Block Type Schemas & Agent Pipeline

### Block JSON Schema

```typescript
type ResponseBlock =
  | { type: "text"; content: string }
  | { type: "metric_cards"; metrics: MetricCard[] }
  | { type: "bar_chart"; title: string; data: ChartDataPoint[]; unit: string; orientation?: "vertical" | "horizontal" }
  | { type: "line_chart"; title: string; series: ChartSeries[]; xLabel?: string; yLabel?: string; unit: string }
  | { type: "comparison_table"; title: string; rows: ComparisonRow[] }
  | { type: "waterfall"; title: string; data: WaterfallDataPoint[]; unit: string }
  | { type: "action_buttons"; buttons: UIActionButton[] };

interface MetricCard {
  label: string;            // e.g. "Total Downtime"
  value: string;            // e.g. "6.2h" (pre-formatted by AI)
  delta?: string | null;    // e.g. "+2.1h vs avg" or null
  sentiment?: "positive" | "negative" | "neutral";
}

interface ChartDataPoint {
  name: string;             // category label
  value: number;            // numeric value
  color?: string;           // optional override
}

interface ChartSeries {
  name: string;             // series label
  data: { x: string; y: number }[];
}

interface ComparisonRow {
  label: string;            // metric name
  valueA: string;           // Period A value (pre-formatted)
  valueB: string;           // Period B value
  delta: string;            // change value
  sentiment: "positive" | "negative" | "neutral";
}

interface WaterfallDataPoint {
  name: string;
  value: number;
  isTotal?: boolean;
}

interface UIActionButton {
  label: string;
  icon?: string;            // lucide icon name
  action: UIAction;
}

type UIAction =
  | { type: "navigate"; page: string }
  | { type: "set_filters"; filters: Partial<{ day: string; station: string; downtimeType: string; hour: number; }> }
  | { type: "set_compare"; periodA: { from: string; to: string }; periodB: { from: string; to: string } }
  | { type: "navigate_and_filter"; page: string; filters: Partial<{ day: string; station: string; downtimeType: string; hour: number; }> };
```

### How the AI Produces Blocks

**Option A: Structured Output (Recommended)** — The response generator uses OpenAI's `.withStructuredOutput()` to return a typed `ResponseBlock[]` array. The system prompt includes block selection rules:

```
BLOCK SELECTION RULES:
- Always start with a text block for the key insight/summary
- Use metric_cards when you have 2-4 key numbers to highlight
- Use bar_chart for category breakdowns or top-N rankings
- Use line_chart for any time-series or trend data
- Use comparison_table when comparing two periods, stations, or groups
- Use waterfall for OEE loss decomposition
- End with action_buttons when the user could benefit from navigating to a page or applying filters
- For simple greetings or capability questions, use only text blocks
```

**Option B: Inline Markers (Fallback)** — If structured output proves unreliable, the response generator outputs markdown with special block markers (`:::metric_cards ... :::`) that the frontend parses. Option A is preferred because it guarantees valid JSON.

### Agent State Changes

Add to `server/agent/state.ts`:

```typescript
responseBlocks: Annotation<ResponseBlock[] | null>({
  reducer: (_, next) => next,
  default: () => null,
}),

analystDataSets: Annotation<Array<{
  query: string;
  columns: string[];
  rows: Record<string, any>[];
  summary: string;
}>>({
  reducer: (_, next) => next,
  default: () => [],
}),
```

### Response Generator Changes

The response generator (`server/agent/nodes/response-generator.ts`):

1. Uses `.withStructuredOutput(responseBlocksSchema)` instead of plain `.invoke()`
2. Returns `{ responseBlocks: [...] }` to state **and** still appends a text-only `AIMessage` to `state.messages`
3. Receives `state.analystDataSets` for raw tabular data to populate charts

**Critical: Preserving the AIMessage** — The response generator must still append an `AIMessage` with text content and blocks in `additional_kwargs`:

```typescript
const textFallback = blocks
  .filter(b => b.type === "text")
  .map(b => b.content)
  .join("\n\n");

return {
  messages: [new AIMessage({
    content: textFallback,
    additional_kwargs: { response_blocks: blocks }
  })],
  responseBlocks: blocks,
};
```

This ensures the summarizer sees text, the checkpointer stores everything, and blocks ride along in metadata.

### Router Changes for Compare

Add to `server/agent/nodes/router.ts`:

```typescript
tool(async () => "", {
  name: "compare_periods",
  description: "Compare production data between two time periods.",
  schema: z.object({
    reasoning: z.string(),
    periodA_description: z.string(),
    periodB_description: z.string(),
    focus: z.string().optional(),
  }),
}),
```

### Compare Page → Chat Communication

Via VarianceContext: Add `pendingCopilotMessage` field that the Compare page sets and the copilot panel consumes.

---

## SSE Protocol & Streaming

### SSE Event Types

| Event | Payload | When |
|---|---|---|
| `progress` | `{ step: string, message: string }` | Each pipeline node starts (existing) |
| `token` | `{ token: string }` | Response generator streams text (existing) |
| `block` | `{ index: number, block: ResponseBlock }` | Each response block is ready (new) |
| `message` | `{ role: "assistant", content: string, blocks?: ResponseBlock[] }` | Full response complete (extended) |
| `error` | `{ error: string }` | Pipeline error (existing) |
| `done` | `{ status: "complete" \| "error" }` | Stream ends (existing) |

### Streaming Strategy

- Text blocks: Content sent via existing `token` events for progressive text rendering
- Non-text blocks (charts, metrics, tables, buttons): Sent as `block` events after the response generator completes
- Final `message` event includes complete `blocks` array

### Message Storage

Blocks are stored as `additional_kwargs` on the `AIMessage` — LangGraph's `PostgresSaver` checkpointer persists them automatically. The `GET /api/copilot/threads/:threadId/messages` endpoint must extract `additional_kwargs.response_blocks` and include them in the response payload.

### Token Streaming with Structured Output

When using `.withStructuredOutput()`, the model returns a complete JSON object rather than streaming tokens. Mitigation: After the response generator completes, extract text blocks and send their content as `token` events, then send non-text blocks as `block` events.

---

## File-Level Change Map

### New Files

| File | Purpose |
|---|---|
| `client/src/components/chat-blocks/block-renderer.tsx` | Switch renderer delegating to sub-renderers |
| `client/src/components/chat-blocks/metric-cards-block.tsx` | Metric card row |
| `client/src/components/chat-blocks/bar-chart-block.tsx` | Recharts BarChart in chat |
| `client/src/components/chat-blocks/line-chart-block.tsx` | Recharts LineChart in chat |
| `client/src/components/chat-blocks/comparison-table-block.tsx` | A-vs-B comparison table |
| `client/src/components/chat-blocks/waterfall-block.tsx` | Waterfall chart |
| `client/src/components/chat-blocks/action-buttons-block.tsx` | Action button row |
| `client/src/hooks/use-ui-action-dispatcher.ts` | Processes UIAction objects |

### Modified Files

| File | Changes |
|---|---|
| `server/agent/state.ts` | Add `responseBlocks` and `analystDataSets` fields |
| `server/agent/nodes/response-generator.ts` | Rewrite to use structured output with block selection rules |
| `server/agent/nodes/data-analyst.ts` | Preserve raw query result rows in `analystDataSets` |
| `server/agent/nodes/load-context.ts` | Add `SEMANTIC_DICTIONARY` constant, dynamic data boundaries |
| `server/agent/nodes/router.ts` | Add `compare_periods` tool |
| `server/agent/copilot-routes.ts` | Add `block` SSE event, extend `message` event, update GET messages |
| `server/agent/config.ts` | Increase `schemaContextMaxTokens` to 12,000, add `COMPARE_PERIODS` constant |
| `client/src/components/ai-copilot-panel.tsx` | Extend Message type, add BlockRenderer, suggestion chips, prefillMessage |
| `client/src/pages/compare-view.tsx` | Add "Ask AI" buttons to "Got Worse" rows |
| `client/src/lib/variance-context.tsx` | Add `pendingCopilotMessage` field |
| `shared/schema.ts` | Add all block and action type definitions |
| `docs/DATA_MODEL.md` | Correct units, add relationship notes |

### Unchanged Files

| File | Why |
|---|---|
| `server/agent/nodes/synthesizer.ts` | Receives more accurate findings but its own logic stays the same |
| `server/agent/nodes/summarize.ts` | Title generation unchanged |
| `server/agent/tools/execute-sql.ts` | Validation, row limits, allowed tables unchanged |
| `server/agent/graph.ts` | Graph structure unchanged — behavior changes are inside existing nodes |
| `server/db/schema.ts` | No database schema changes |
| `server/postgres-storage.ts` | Frontend query logic unchanged |

### Files Changed by Phase

| File | Phase 0 | Phase 1 | Phase 2 | Phase 3 | Phase 4 | Phase 5 | Phase 6 |
|---|---|---|---|---|---|---|---|
| `server/agent/nodes/load-context.ts` | Major | — | — | — | — | — | — |
| `server/agent/nodes/data-analyst.ts` | Medium | — | Minor | — | — | — | — |
| `server/agent/config.ts` | Trivial | — | — | — | — | Minor | — |
| `docs/DATA_MODEL.md` | Medium | — | — | — | — | — | — |
| `shared/schema.ts` | — | Medium | — | — | — | — | — |
| `server/agent/state.ts` | — | — | Medium | — | — | — | — |
| `server/agent/nodes/response-generator.ts` | — | — | Major | Minor | Minor | Minor | — |
| `server/agent/copilot-routes.ts` | — | — | Major | — | — | — | — |
| `server/agent/nodes/router.ts` | — | — | — | — | — | Major | — |
| `client/src/components/ai-copilot-panel.tsx` | — | Medium | Major | — | Minor | Minor | Medium |
| `client/src/components/chat-blocks/*` | — | Medium | — | Major | Medium | — | — |
| `client/src/pages/compare-view.tsx` | — | — | — | — | — | Medium | — |
| `client/src/lib/variance-context.tsx` | — | — | — | — | — | Minor | — |

---

## Implementation Sequence

### Phase 0: Data Foundation (PREREQUISITE — Do This First)

**Goal**: The AI agent produces accurate SQL with correct units, proper filtering, and domain awareness.

**Dependencies**: None — this is the first phase.

1. Write the `SEMANTIC_DICTIONARY` constant in `load-context.ts` containing all 7 sections of the semantic data dictionary
2. Add dynamic data boundary queries to `buildSchemaContext()`
3. Increase `schemaContextMaxTokens` from 6,000 to 12,000 in `config.ts`
4. Rewrite `ANALYST_SYSTEM_PROMPT` in `data-analyst.ts` with domain-expert manufacturing prompt
5. Correct `docs/DATA_MODEL.md`: change `downtime_duration` unit from "seconds" to "minutes", add KPI loss vs downtime relationship notes
6. **Test**: Run all 10 validation questions. Verify correct units, filters, German term translation, data boundary awareness.
7. **Test**: Ask "Compare November to October downtime" and verify the CTE comparison pattern

### Phase 1: Structured Blocks Infrastructure

**Goal**: Get block types defined and one block type rendering in the chat.

**Dependencies**: Phase 0 (data must be accurate before rendering it in charts)

1. Define all block and UI action type definitions in `shared/schema.ts`
2. Create `BlockRenderer` component and the `text` block renderer
3. Create `metric-cards-block.tsx` renderer
4. Update `AICopilotPanel` message rendering to use `BlockRenderer`
5. **Test**: Manually construct a message with blocks and verify rendering

### Phase 2: Agent Produces Blocks

**Goal**: The response generator outputs structured blocks instead of plain text.

**Dependencies**: Phase 1

1. Add `responseBlocks` and `analystDataSets` to agent state
2. Update data analyst to preserve raw query results in `analystDataSets`
3. Rewrite response generator for structured output with `ResponseBlock[]` schema
4. Update `copilot-routes.ts` SSE streaming for block events
5. Update `GET /messages` endpoint to extract blocks from `additional_kwargs`
6. Update `AICopilotPanel` SSE handler for `block` events
7. **Test**: Ask a data question and verify structured response. Reload thread, verify blocks persist.

### Phase 3: Chart Blocks

**Goal**: The AI can render bar charts and line charts in chat.

**Dependencies**: Phase 2

1. Build `bar-chart-block.tsx` and `line-chart-block.tsx` renderers
2. Build `comparison-table-block.tsx` renderer
3. Build `waterfall-block.tsx` renderer
4. Update response generator prompt with chart selection rules
5. **Test**: Ask "What caused the most downtime last Tuesday?" and verify a bar chart appears

### Phase 4: UI Action System

**Goal**: Clicking action buttons in chat navigates pages and sets filters.

**Dependencies**: Phase 3

1. Build `use-ui-action-dispatcher.ts` hook
2. Build `action-buttons-block.tsx` renderer
3. Wire up the dispatcher in the copilot panel
4. Update response generator prompt to emit action buttons
5. **Test**: Ask about a station, click "View Station 325" button, verify navigation + filter

### Phase 5: Chat-Driven Compare

**Goal**: Users can set up comparisons via chat, and Compare page can trigger AI investigations.

**Dependencies**: Phase 4

1. Add `compare_periods` tool to the router
2. Update data analyst prompt with comparison query patterns
3. Update response generator to emit `set_compare` UI actions
4. Add "Ask AI" buttons to Compare page
5. Add `pendingCopilotMessage` to VarianceContext
6. Wire up Compare page → Copilot panel message flow
7. **Test**: Say "Compare this week to last week" in chat, verify comparison table. Click "Open Compare view." On Compare page, click "Ask AI" next to a worsened type.

### Phase 6: Context-Aware Suggestions

**Goal**: Smart suggestion chips appear based on current page and filters.

**Dependencies**: Phase 2

1. Build `generateSuggestions()` function (rule-based, pure frontend)
2. Add suggestion chips UI to `AICopilotPanel`
3. Wire up chip clicks to auto-submit
4. Add `useLocation()` for page detection
5. **Test**: Navigate to Calendar, select a day, open chat, verify relevant suggestions

### Phase Dependency Graph

```
Phase 0 (Data Foundation)
    ↓
Phase 1 (Block Infrastructure)
    ↓
Phase 2 (Agent Produces Blocks) ──→ Phase 6 (Suggestion Chips)
    ↓
Phase 3 (Chart Blocks)
    ↓
Phase 4 (UI Action System)
    ↓
Phase 5 (Chat-Driven Compare)
```

---

## Open Questions & Risks

### Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Semantic dictionary increases context size (~10K tokens) | Higher cost per query, possible attention dilution | Monitor token usage; move to dynamic section loading if needed |
| Agent ignores dictionary rules despite prompt | Wrong units, incorrect filters | Include "common mistakes" as negative examples; add validation warnings in execute-sql.ts |
| Structured output may not reliably produce valid chart data | Charts render empty or with wrong data | Validate block JSON before sending; fall back to text-only |
| Response generator latency increases with structured output | User waits longer | Stream text blocks first, then chart blocks |
| Chart data may not match Recharts' expected format | Runtime rendering errors | Add normalization layer in each chart block renderer |
| AI may overuse charts for simple questions | Cluttered responses | Strong prompt rules: "Only use chart blocks when you have 3+ data points" |
| Query patterns become stale as data evolves | Agent uses outdated patterns | Dynamic data boundary query ensures agent knows current ranges |
| KPI loss unit remains ambiguous | Agent approximates incorrectly | Document as "relative comparison only"; guide agent to use downtime_duration for absolutes |

### Design Questions

1. **Chart interactivity in chat**: Should charts be click-to-drill (clicking a bar filters to that category)? Or hover-only in v1?
   - **Recommendation**: Hover-only in v1. Click-to-drill adds complexity and the action buttons serve the navigation purpose.

2. **Suggestion chip persistence**: Should suggestions disappear after the first message, or always show?
   - **Recommendation**: Show only when the chat is empty (no messages). After the first message, the conversation provides its own context.

3. **Block rendering during streaming**: Should chart blocks animate in, or appear all at once?
   - **Recommendation**: Text streams progressively (token by token). Charts and metric cards appear all at once when ready. This matches user expectations — text is "being written," charts are "being computed."

### Phase 0 File-Level Change Map

| File | Changes | Effort |
|---|---|---|
| `server/agent/nodes/load-context.ts` | Add `SEMANTIC_DICTIONARY` constant (~250 lines), add dynamic data boundary queries, restructure output | High |
| `server/agent/nodes/data-analyst.ts` | Rewrite `ANALYST_SYSTEM_PROMPT` (~40 → ~60 lines), add critical rules, filter mapping, query strategy | Medium |
| `server/agent/config.ts` | Increase `schemaContextMaxTokens` from 6,000 to 12,000 | Trivial |
| `docs/DATA_MODEL.md` | Correct units, add relationship notes, update conversion chain | Low |

| File NOT Modified | Why |
|---|---|
| `server/db/schema.ts` | No schema changes |
| `server/agent/tools/execute-sql.ts` | SQL execution unchanged |
| `server/agent/nodes/router.ts` | Router logic unchanged in Phase 0 |
| `server/agent/nodes/synthesizer.ts` | Receives more accurate findings, own logic unchanged |
| `server/agent/nodes/response-generator.ts` | Modified in Phase 2, not Phase 0 |
| `server/agent/graph.ts` | Graph structure unchanged |
| `server/postgres-storage.ts` | Frontend query logic unchanged |
| `shared/schema.ts` | No new types in Phase 0 |
