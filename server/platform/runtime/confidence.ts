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
    (e) => e.content.toLowerCase().includes("root cause") && e.type === "finding"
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

  const dataContribution = Math.min(factors.corroboratingDataPoints * 0.12, 0.48);
  score += dataContribution;

  if (factors.rootCauseIdentified) {
    score += 0.3;
  }

  score += factors.crossQueryConsistency * 0.15;
  score -= Math.min(factors.dataGaps * 0.08, 0.24);
  score -= Math.min(factors.deadEndsHit * 0.05, 0.15);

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
