# Metrics Analysis Guide

## Key Metrics
- **Throughput**: Target >= 85%. Values below indicate capacity issues.
- **Error Rate**: Target <= 3%. Spikes correlate with deployments or infrastructure issues.
- **Latency**: Target <= 200ms. Degradation often indicates database or network problems.

## Analysis Pattern
1. Check current values against thresholds
2. Look for trends (improving/degrading)
3. Correlate anomalies with events (deployments, incidents)
4. Identify the component/service responsible
