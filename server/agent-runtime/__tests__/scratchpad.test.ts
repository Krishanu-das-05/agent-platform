import { describe, it, expect } from "vitest";
import { Scratchpad } from "../scratchpad";

describe("Scratchpad", () => {
  it("adds plans and observations", () => {
    const pad = new Scratchpad();
    pad.addPlan("Query KPI data");
    pad.addObservation("Returned 10 rows", "execute_kpi_sql", 10);

    expect(pad.getEntryCount()).toBe(2);
    expect(pad.getObservationCount()).toBe(1);
  });

  it("adds findings with confidence scores", () => {
    const pad = new Scratchpad();
    pad.addFinding("OEE was 82% on Monday", 0.9);
    pad.addFinding("Station A had highest downtime", 0.7);

    const findings = pad.extractFindings();
    expect(findings).toHaveLength(2);
    expect(findings[0].confidence).toBe(0.9);
    expect(findings[0].content).toBe("OEE was 82% on Monday");
    expect(findings[0].type).toBe("data_point");
  });

  it("tracks dead ends after 3 failures", () => {
    const pad = new Scratchpad();
    const hypothesis = "execute_kpi_sql: SELECT * FROM wrong_table";

    const r1 = pad.trackDeadEnd(hypothesis);
    expect(r1.isDeadEnd).toBe(false);
    expect(r1.hint).toBeNull();

    pad.trackDeadEnd(hypothesis);
    const r3 = pad.trackDeadEnd(hypothesis);
    expect(r3.isDeadEnd).toBe(true);
    expect(r3.hint).toContain("failed 3 times");
  });

  it("generates reasoning context with dead ends first", () => {
    const pad = new Scratchpad();
    pad.addPlan("Step 1");
    pad.addObservation("Got data", "sql_tool", 5);

    // Trigger dead end
    for (let i = 0; i < 3; i++) {
      pad.trackDeadEnd("bad approach");
    }

    pad.addFinding("Found something", 0.8);

    const context = pad.toReasoningContext();
    const deadEndPos = context.indexOf("Dead Ends");
    const findingsPos = context.indexOf("Confirmed Findings");
    expect(deadEndPos).toBeGreaterThanOrEqual(0);
    expect(findingsPos).toBeGreaterThan(deadEndPos);
  });

  it("respects token budget in reasoning context", () => {
    const pad = new Scratchpad();
    for (let i = 0; i < 50; i++) {
      pad.addObservation(`Observation ${i} with long content: ${"x".repeat(100)}`, "tool", i);
    }

    const context = pad.toReasoningContext(1000);
    expect(context.length).toBeLessThan(5000);
  });

  it("serializes and deserializes correctly", () => {
    const pad = new Scratchpad();
    pad.addPlan("Plan A");
    pad.addObservation("Obs 1", "tool1", 5);
    pad.addFinding("Finding 1", 0.8);

    const serialized = pad.serialize();
    const restored = Scratchpad.deserialize(serialized);

    expect(restored.getEntryCount()).toBe(3);
    expect(restored.extractFindings()).toHaveLength(1);
    expect(restored.getObservationCount()).toBe(1);
  });

  it("getLastEntry returns the most recent entry", () => {
    const pad = new Scratchpad();
    expect(pad.getLastEntry()).toBeNull();

    pad.addPlan("First");
    pad.addObservation("Second", "tool", 1);

    const last = pad.getLastEntry();
    expect(last?.type).toBe("observation");
    expect(last?.content).toBe("Second");
  });

  it("clear removes all entries", () => {
    const pad = new Scratchpad();
    pad.addPlan("Plan");
    pad.addFinding("Finding", 0.5);
    pad.clear();

    expect(pad.getEntryCount()).toBe(0);
    expect(pad.extractFindings()).toHaveLength(0);
    expect(pad.hasDeadEnds()).toBe(false);
  });
});
