import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../db/connection", () => ({
  query: vi.fn(),
}));

import { getFeatureFlags, invalidateFlagCache } from "../feature-flags";
import { query } from "../../db/connection";

const mockedQuery = vi.mocked(query);

describe("Feature Flags", () => {
  beforeEach(() => {
    invalidateFlagCache();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses env var as fallback when DB returns no value for a flag", async () => {
    vi.stubEnv("NERVE_SYSTEM_ENABLED", "false");

    mockedQuery.mockResolvedValueOnce({
      rows: [
        { key: "USE_NEW_RUNTIME", value: "true" },
      ],
      rowCount: 1,
    } as any);

    const flags = await getFeatureFlags();
    expect(flags.nerveSystemEnabled).toBe(false);
    expect(flags.useNewRuntime).toBe(true);
  });

  it("DB value takes priority over env var", async () => {
    vi.stubEnv("NERVE_SYSTEM_ENABLED", "true");

    mockedQuery.mockResolvedValueOnce({
      rows: [
        { key: "NERVE_SYSTEM_ENABLED", value: "false" },
      ],
      rowCount: 1,
    } as any);

    const flags = await getFeatureFlags();
    expect(flags.nerveSystemEnabled).toBe(false);
  });
});
