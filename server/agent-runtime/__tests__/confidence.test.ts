import { describe, it, expect } from "vitest";
import {
  computeConfidence,
  shouldTerminate,
  shouldOfferCheckpoint,
  extractConfidenceFactors,
  type ConfidenceFactors,
} from "../confidence";
import { Scratchpad } from "../scratchpad";

describe("computeConfidence", () => {
  it("returns 0 for empty factors", () => {
    const factors: ConfidenceFactors = {
      corroboratingDataPoints: 0,
      rootCauseIdentified: false,
      crossQueryConsistency: 0,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 0,
    };
    expect(computeConfidence(factors)).toBe(0);
  });

  it("increases with corroborating data points (diminishing returns)", () => {
    const base: ConfidenceFactors = {
      corroboratingDataPoints: 1,
      rootCauseIdentified: false,
      crossQueryConsistency: 0,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 1,
    };
    const more: ConfidenceFactors = { ...base, corroboratingDataPoints: 4, totalObservations: 4 };

    const c1 = computeConfidence(base);
    const c4 = computeConfidence(more);
    expect(c4).toBeGreaterThan(c1);
    expect(c4).toBeLessThanOrEqual(0.48);
  });

  it("gives major boost for root cause identification", () => {
    const without: ConfidenceFactors = {
      corroboratingDataPoints: 2,
      rootCauseIdentified: false,
      crossQueryConsistency: 0.5,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 2,
    };
    const with_: ConfidenceFactors = { ...without, rootCauseIdentified: true };

    expect(computeConfidence(with_) - computeConfidence(without)).toBeCloseTo(0.3, 1);
  });

  it("reduces confidence for data gaps", () => {
    const noGaps: ConfidenceFactors = {
      corroboratingDataPoints: 3,
      rootCauseIdentified: false,
      crossQueryConsistency: 0.5,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 3,
    };
    const withGaps: ConfidenceFactors = { ...noGaps, dataGaps: 2 };

    expect(computeConfidence(withGaps)).toBeLessThan(computeConfidence(noGaps));
  });

  it("reduces confidence for dead ends", () => {
    const noDeadEnds: ConfidenceFactors = {
      corroboratingDataPoints: 3,
      rootCauseIdentified: false,
      crossQueryConsistency: 0.5,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 3,
    };
    const withDeadEnds: ConfidenceFactors = { ...noDeadEnds, deadEndsHit: 2 };

    expect(computeConfidence(withDeadEnds)).toBeLessThan(computeConfidence(noDeadEnds));
  });

  it("clamps between 0 and 1", () => {
    const maxed: ConfidenceFactors = {
      corroboratingDataPoints: 10,
      rootCauseIdentified: true,
      crossQueryConsistency: 1.0,
      dataGaps: 0,
      deadEndsHit: 0,
      totalObservations: 10,
    };
    expect(computeConfidence(maxed)).toBeLessThanOrEqual(1);
    expect(computeConfidence(maxed)).toBeGreaterThan(0.8);

    const worst: ConfidenceFactors = {
      corroboratingDataPoints: 0,
      rootCauseIdentified: false,
      crossQueryConsistency: 0,
      dataGaps: 5,
      deadEndsHit: 5,
      totalObservations: 0,
    };
    expect(computeConfidence(worst)).toBeGreaterThanOrEqual(0);
  });

  it("ensures floor of 0.1 when observations exist", () => {
    const struggling: ConfidenceFactors = {
      corroboratingDataPoints: 0,
      rootCauseIdentified: false,
      crossQueryConsistency: 0,
      dataGaps: 3,
      deadEndsHit: 3,
      totalObservations: 3,
    };
    expect(computeConfidence(struggling)).toBeGreaterThanOrEqual(0.1);
  });
});

describe("shouldTerminate", () => {
  it("terminates at confidence >= 0.85", () => {
    expect(shouldTerminate(0.85, 3, 20)).toBe(true);
    expect(shouldTerminate(0.90, 1, 20)).toBe(true);
  });

  it("terminates at max iterations", () => {
    expect(shouldTerminate(0.5, 20, 20)).toBe(true);
    expect(shouldTerminate(0.1, 10, 10)).toBe(true);
  });

  it("does not terminate below thresholds", () => {
    expect(shouldTerminate(0.84, 5, 20)).toBe(false);
    expect(shouldTerminate(0.5, 10, 20)).toBe(false);
  });
});

describe("shouldOfferCheckpoint", () => {
  it("offers checkpoint when confidence low and iterations high", () => {
    expect(shouldOfferCheckpoint(0.3, 12)).toBe(true);
    expect(shouldOfferCheckpoint(0.39, 10)).toBe(true);
  });

  it("does not offer when confidence is acceptable", () => {
    expect(shouldOfferCheckpoint(0.5, 12)).toBe(false);
    expect(shouldOfferCheckpoint(0.85, 15)).toBe(false);
  });

  it("does not offer early in the investigation", () => {
    expect(shouldOfferCheckpoint(0.1, 5)).toBe(false);
    expect(shouldOfferCheckpoint(0.2, 9)).toBe(false);
  });
});

describe("extractConfidenceFactors", () => {
  it("extracts from a populated scratchpad", () => {
    const pad = new Scratchpad();
    pad.addObservation("Got 5 rows", "tool", 5);
    pad.addObservation("Got 3 rows", "tool", 3);
    pad.addObservation("Got 0 rows", "tool", 0);
    pad.addFinding("Root cause: Station A overheated", 0.8);

    const factors = extractConfidenceFactors(pad);
    expect(factors.corroboratingDataPoints).toBe(2);
    expect(factors.dataGaps).toBe(1);
    expect(factors.totalObservations).toBe(3);
    expect(factors.rootCauseIdentified).toBe(true);
  });
});
