import type { Scratchpad } from "./scratchpad";

// ---------------------------------------------------------------------------
// Confidence Scoring
// ---------------------------------------------------------------------------

export interface ConfidenceFactors {
  corroboratingDataPoints: number;
  rootCauseIdentified: boolean;
  crossQueryConsistency: number;
  dataGaps: number;
  deadEndsHit: number;
  totalObservations: number;
}

export function extractConfidenceFactors(scratchpad: Scratchpad): ConfidenceFactors {
  const entries = scratchpad.serialize();

  const observations = entries.filter((e) => e.type === "observation");
  const findings = entries.filter((e) => e.type === "finding");
  const deadEnds = entries.filter((e) => e.type === "dead_end");

  const nonEmptyObservations = observations.filter(
    (e) => e.rowCount === undefined || e.rowCount > 0
  );

  const rootCauseIdentified = findings.some(
    (f) => f.confidence !== undefined && f.confidence >= 0.7
  ) || entries.some(
    (e) => (e.content.toLowerCase().includes("root cause") || e.content.includes("[ANOMALY DETECTED]")) && (e.type === "finding" || e.type === "observation")
  );

  const consistentFindings = findings.length > 1
    ? findings.filter((f) => (f.confidence || 0) >= 0.5).length / findings.length
    : findings.length > 0 ? 0.5 : 0;

  const dataGaps = observations.filter(
    (e) => e.rowCount === 0
  ).length;

  return {
    corroboratingDataPoints: nonEmptyObservations.length,
    rootCauseIdentified,
    crossQueryConsistency: consistentFindings,
    dataGaps,
    deadEndsHit: deadEnds.length,
    totalObservations: observations.length,
  };
}

export function computeConfidence(factors: ConfidenceFactors): number {
  let score = 0;

  // Successful SQL queries returning data: +25 per hit, max 50
  score += Math.min(factors.corroboratingDataPoints * 0.25, 0.50);

  // Cross-domain correlation (2+ data points with consistency): +20
  if (factors.corroboratingDataPoints >= 2 && factors.crossQueryConsistency >= 0.5) {
    score += 0.20;
  }

  // Root cause identified (anomaly flagged + explanation): +20
  if (factors.rootCauseIdentified) {
    score += 0.20;
  }

  // No SQL errors across all iterations: +10
  if (factors.dataGaps === 0 && factors.totalObservations > 0) {
    score += 0.10;
  }

  // Dead ends: -10 each, max -20
  score -= Math.min(factors.deadEndsHit * 0.10, 0.20);

  // Data gaps (0-row queries): -10 each, max -20
  score -= Math.min(factors.dataGaps * 0.10, 0.20);

  if (factors.totalObservations > 0 && score < 0.1) {
    score = 0.1;
  }

  return Math.max(0, Math.min(1, score));
}

export function updateConfidence(scratchpad: Scratchpad): number {
  const factors = extractConfidenceFactors(scratchpad);
  return computeConfidence(factors);
}

export function shouldTerminate(confidence: number, iteration: number, maxIterations: number): boolean {
  if (confidence >= 0.85) return true;
  if (iteration >= maxIterations) return true;
  return false;
}

export function shouldOfferCheckpoint(confidence: number, iteration: number): boolean {
  return confidence < 0.40 && iteration >= 10;
}
