import { describe, it, expect, vi, beforeEach } from "vitest";
import { InsightVault } from "../insight-vault";
import type { QueryFn } from "../insight-vault";

vi.mock("../embedding-service", () => ({
  getEmbeddingService: () => ({
    isAvailable: () => true,
    embed: vi.fn(async (text: string) => {
      // Return a deterministic fake embedding based on text hash
      const hash = text.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
      return Array(1536).fill(0).map((_, i) => Math.sin(hash + i) * 0.1);
    }),
    embedBatch: vi.fn(async (texts: string[]) => {
      return texts.map((text) => {
        const hash = text.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
        return Array(1536).fill(0).map((_, i) => Math.sin(hash + i) * 0.1);
      });
    }),
  }),
  cosineSimilarity: (a: number[], b: number[]) => {
    if (a.length === 0 || b.length === 0) return 0;
    let dot = 0, magA = 0, magB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }
    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
  },
}));

function createMockQueryFn(existingInsights: any[] = []): QueryFn {
  const insertedRows: any[] = [];

  return vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes("SELECT") && sql.includes("insight_vault") && sql.includes("embedding IS NOT NULL")) {
      return { rows: existingInsights, rowCount: existingInsights.length };
    }
    if (sql.includes("SELECT") && sql.includes("insight_vault")) {
      return { rows: existingInsights, rowCount: existingInsights.length };
    }
    if (sql.includes("INSERT INTO insight_vault")) {
      insertedRows.push(params);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("UPDATE insight_vault")) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }) as QueryFn;
}

describe("InsightVault", () => {
  it("stores new insights when no duplicates exist", async () => {
    const queryFn = createMockQueryFn([]);
    const vault = new InsightVault(queryFn, "factorymind");

    await vault.extractAndStore("task-1", [
      { content: "OEE dropped to 62% on station S12 during night shift", confidence: 0.85, type: "data_point" },
    ], "Investigate OEE");

    expect(queryFn).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO insight_vault"),
      expect.arrayContaining([
        expect.any(String), // id
        expect.any(String), // title
        expect.any(String), // summary
        expect.stringContaining("OEE dropped"),
      ])
    );
  });

  it("corroborates existing insight when duplicate is found (similarity >= 0.85)", async () => {
    // Create an existing insight with an embedding that will match the new finding
    const fakeEmbedding = (() => {
      const text = "OEE dropped to 62% on station S12 during night shift";
      const hash = text.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
      return Array(1536).fill(0).map((_, i) => Math.sin(hash + i) * 0.1);
    })();

    const existingInsights = [{
      id: "existing-1",
      embedding: JSON.stringify(fakeEmbedding),
    }];

    const queryFn = createMockQueryFn(existingInsights);
    const vault = new InsightVault(queryFn, "factorymind");

    await vault.extractAndStore("task-2", [
      { content: "OEE dropped to 62% on station S12 during night shift", confidence: 0.9, type: "data_point" },
    ], "Investigate OEE");

    // Should corroborate (UPDATE) instead of INSERT
    expect(queryFn).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE insight_vault"),
      expect.arrayContaining(["existing-1"])
    );
    // Should NOT have inserted a new row
    const insertCalls = (queryFn as any).mock.calls.filter(
      (c: any[]) => c[0].includes("INSERT INTO insight_vault")
    );
    expect(insertCalls.length).toBe(0);
  });

  it("gracefully degrades when embedding service is unavailable", async () => {
    // Override the mock to simulate unavailable embeddings
    vi.doMock("../embedding-service", () => ({
      getEmbeddingService: () => ({
        isAvailable: () => false,
        embed: async () => [],
        embedBatch: async (texts: string[]) => texts.map(() => []),
      }),
      cosineSimilarity: () => 0,
    }));

    const queryFn = createMockQueryFn([]);
    const vault = new InsightVault(queryFn, "factorymind");

    // Should not throw
    await expect(
      vault.extractAndStore("task-3", [
        { content: "Some finding", confidence: 0.8, type: "data_point" },
      ], "objective")
    ).resolves.toBeUndefined();

    // getRelevant should return empty array without throwing
    const results = await vault.getRelevant("some query");
    expect(Array.isArray(results)).toBe(true);
  });
});
