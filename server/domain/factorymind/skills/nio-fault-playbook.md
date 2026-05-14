---
name: NIO Fault Investigation Playbook
description: Step-by-step guide for investigating NIO (Not-In-Order) faults in MRS manufacturing data
type: domain_guide
tags: [nio, faults, quality, rework, investigation]
---

# NIO Fault Investigation Playbook

## Data Sources
- `faults_data`: Contains fault records with symptom, cause, rework codes
- `orders_data`: Links faults to vehicle orders and production sequence
- `screw_measurements`: Bolt/screw torque and angle measurements

## Key Columns (faults_data)
- `fault_description`: What went wrong (symptom)
- `fault_cause`: Root cause classification
- `rework_description`: How it was fixed
- `station`: Where the fault was detected
- `date`, `shift`: When it occurred
- `order_number`: Links to orders_data

## Investigation Flow
1. **Scope the problem**: Count faults by station, date range, and type
2. **Identify patterns**: Group by fault_cause — look for concentration
3. **Temporal analysis**: Are faults clustered in specific shifts or hours?
4. **Station correlation**: Do faults correlate with downtime at upstream stations?
5. **Cross-reference screws**: For assembly faults, check screw_measurements for angle/torque deviations

## Common Fault Patterns
- **Shift-dependent**: Training issue or fatigue in late shifts
- **Station-concentrated**: Tooling wear or calibration drift
- **Order-correlated**: Variant-specific assembly difficulty
- **Time-clustered**: Material batch issue

## NIO Rate Calculation
NIO Rate = (Fault Count / Total Orders) × 100
- Typical target: < 2%
- Alert threshold: > 5%
