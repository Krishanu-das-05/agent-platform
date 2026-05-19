import type {
  CapabilityDefinition,
  CapabilityRecord,
  CapabilityTelemetry,
  CapabilitySearchResult,
  CapabilityExecutionResult,
} from "./capability-types";
import { getEmbeddingService, cosineSimilarity } from "../memory/embedding-service";

const EMPTY_TELEMETRY: CapabilityTelemetry = {
  executionCount: 0,
  avgLatencyMs: 0,
  successCount: 0,
  failureCount: 0,
  lastExecutedAt: null,
  lastError: null,
};

export class CapabilityRegistry {
  private capabilities = new Map<string, CapabilityRecord>();
  private executors = new Map<string, (input: Record<string, unknown>) => Promise<CapabilityExecutionResult>>();
  private persistFn: ((records: CapabilityRecord[]) => Promise<void>) | null = null;

  setPersistFunction(fn: (records: CapabilityRecord[]) => Promise<void>): void {
    this.persistFn = fn;
  }

  async register(
    def: CapabilityDefinition,
    executor?: (input: Record<string, unknown>) => Promise<CapabilityExecutionResult>
  ): Promise<void> {
    const embeddingService = getEmbeddingService();
    const embeddingText = `${def.name}: ${def.description}. Tags: ${def.tags.join(", ")}`;
    const embedding = await embeddingService.embed(embeddingText);

    const record: CapabilityRecord = {
      ...def,
      embedding,
      telemetry: { ...EMPTY_TELEMETRY },
      registeredAt: new Date().toISOString(),
    };

    this.capabilities.set(def.id, record);
    if (executor) {
      this.executors.set(def.id, executor);
    }
  }

  unregister(id: string): boolean {
    this.executors.delete(id);
    return this.capabilities.delete(id);
  }

  get(id: string): CapabilityRecord | undefined {
    return this.capabilities.get(id);
  }

  has(id: string): boolean {
    return this.capabilities.has(id);
  }

  list(): CapabilityRecord[] {
    return [...this.capabilities.values()];
  }

  listByCategory(category: CapabilityDefinition["category"]): CapabilityRecord[] {
    return this.list().filter((c) => c.category === category);
  }

  async search(query: string, limit: number = 10): Promise<CapabilitySearchResult[]> {
    const embeddingService = getEmbeddingService();
    const queryEmbedding = await embeddingService.embed(query);

    if (queryEmbedding.length === 0) {
      return this.list()
        .slice(0, limit)
        .map((c) => ({ capability: c, score: 0 }));
    }

    const scored = this.list()
      .map((capability) => ({
        capability,
        score: capability.embedding.length > 0
          ? cosineSimilarity(queryEmbedding, capability.embedding)
          : 0,
      }))
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, limit);
  }

  async execute(id: string, input: Record<string, unknown>): Promise<CapabilityExecutionResult> {
    const record = this.capabilities.get(id);
    if (!record) {
      return { success: false, data: null, durationMs: 0, error: `Capability not found: ${id}` };
    }

    const executor = this.executors.get(id);
    if (!executor) {
      return { success: false, data: null, durationMs: 0, error: `No executor registered for: ${id}` };
    }

    const start = Date.now();
    try {
      const result = await executor(input);
      const durationMs = Date.now() - start;

      this.updateTelemetry(id, { success: result.success, durationMs, error: result.error });

      return { ...result, durationMs };
    } catch (err) {
      const durationMs = Date.now() - start;
      const error = err instanceof Error ? err.message : String(err);
      this.updateTelemetry(id, { success: false, durationMs, error });
      return { success: false, data: null, durationMs, error };
    }
  }

  getCount(): number {
    return this.capabilities.size;
  }

  getTelemetry(id: string): CapabilityTelemetry | null {
    return this.capabilities.get(id)?.telemetry ?? null;
  }

  getAllTelemetry(): Array<{ id: string; name: string; telemetry: CapabilityTelemetry }> {
    return this.list().map((c) => ({ id: c.id, name: c.name, telemetry: c.telemetry }));
  }

  async persist(): Promise<void> {
    if (this.persistFn) {
      await this.persistFn(this.list());
    }
  }

  private updateTelemetry(
    id: string,
    result: { success: boolean; durationMs: number; error?: string }
  ): void {
    const record = this.capabilities.get(id);
    if (!record) return;

    const t = record.telemetry;
    const newCount = t.executionCount + 1;
    t.avgLatencyMs = Math.round((t.avgLatencyMs * t.executionCount + result.durationMs) / newCount);
    t.executionCount = newCount;
    t.lastExecutedAt = new Date().toISOString();

    if (result.success) {
      t.successCount++;
    } else {
      t.failureCount++;
      t.lastError = result.error || "Unknown error";
    }

    record.metadata.avgExecutionMs = t.avgLatencyMs;
    record.metadata.reliabilityScore = newCount > 0 ? t.successCount / newCount : 1;
  }
}

let instance: CapabilityRegistry | null = null;

export function getCapabilityRegistry(): CapabilityRegistry {
  if (!instance) {
    instance = new CapabilityRegistry();
  }
  return instance;
}
