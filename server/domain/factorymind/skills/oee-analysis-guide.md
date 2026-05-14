---
name: OEE Analysis Guide
description: How to calculate and interpret OEE (Overall Equipment Effectiveness) for Hall 46 production lines
type: domain_guide
tags: [oee, kpi, availability, performance, quality]
---

# OEE Analysis Guide — Hall 46

OEE = Availability × Performance × Quality

## Data Source
Table: `kpi_shift_indicators`
Key columns: `oee`, `availability`, `performance`, `quality`, `date`, `shift`, `station`

## Interpretation Thresholds
- OEE > 85%: World-class
- OEE 65-85%: Typical, room for improvement
- OEE < 65%: Significant losses, requires investigation

## Common Loss Categories
1. **Availability losses**: Unplanned downtime, changeovers, setup
2. **Performance losses**: Reduced speed, minor stops, idling
3. **Quality losses**: Scrap, rework, NIO parts

## Investigation Steps
1. Check which of the 3 factors (A/P/Q) is the primary driver of low OEE
2. For availability: cross-reference with `downtime_events` table
3. For quality: check `faults_data` for NIO rates and fault patterns
4. Always filter by shift and station — OEE varies significantly between shifts

## Key Relationships
- Availability drop → check downtime_events for same station/date
- Quality drop → check faults_data NIO counts, screw_measurements reject rates
- Performance drop → often correlates with minor stops (not logged as downtime)
