---
name: Downtime Classification Guide
description: Understanding downtime event types, hierarchies, and impact analysis for Hall 46
type: domain_guide
tags: [downtime, availability, stations, classification, impact]
---

# Downtime Classification Guide — Hall 46

## Data Source
Table: `downtime_events`
Key columns: `station`, `reason`, `category`, `duration_minutes`, `date`, `shift`, `start_time`, `end_time`

## Classification Hierarchy
1. **Planned**: Scheduled maintenance, changeovers, breaks
2. **Unplanned**: Breakdowns, material shortages, quality stops
3. **External**: Power outages, IT system failures, supply chain

## Impact Analysis
- Duration alone is insufficient — frequency × duration gives true impact
- Short frequent stops (< 5 min) are often performance losses, not downtime
- Long single events (> 30 min) require root cause investigation

## Investigation Steps
1. **Aggregate**: Total downtime by station for the date range
2. **Pareto**: Top 5 reasons by total duration (80/20 rule)
3. **Trend**: Compare week-over-week for same station
4. **Correlation**: Check if downstream stations have cascading stops
5. **Shift comparison**: Same station, different shifts — rules out equipment vs operator issues

## Key Metrics
- MTBF (Mean Time Between Failures): higher = better reliability
- MTTR (Mean Time To Repair): lower = better maintenance response
- Availability = (Planned Production Time - Downtime) / Planned Production Time

## Relationship to OEE
Downtime directly reduces the Availability factor in OEE. A 10% drop in availability can cause a 10% OEE reduction even if Performance and Quality remain constant.
