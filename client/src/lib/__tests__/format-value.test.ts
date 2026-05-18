import { describe, it, expect } from "vitest";
import { formatValue, formatColumnHeader } from "../format-value";

describe("formatValue", () => {
  it("formats hours with 2 decimal places", () => {
    expect(formatValue(16.3163888888888889, "downtime_hours")).toBe("16.32h");
  });

  it("formats percentage columns", () => {
    expect(formatValue(64.67, "avg_oee")).toBe("64.67%");
  });

  it("returns dash for null", () => {
    expect(formatValue(null, "any")).toBe("—");
  });
});

describe("formatColumnHeader", () => {
  it("formats snake_case with OEE acronym", () => {
    expect(formatColumnHeader("avg_oee")).toBe("Avg OEE");
  });
});
