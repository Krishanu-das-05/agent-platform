import OpenAI from "openai";

// ---------------------------------------------------------------------------
// EmbeddingService — OpenAI text-embedding-3-small with LRU cache
// ---------------------------------------------------------------------------

const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMENSIONS = 1536;
const LRU_MAX_SIZE = 500;

type EmbeddingVector = number[];

class LRUCache<K, V> {
  private map = new Map<K, V>();
  private maxSize: number;

  constructor(maxSize: number) {
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value !== undefined) {
      this.map.delete(key);
      this.map.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, value);
  }

  get size(): number {
    return this.map.size;
  }
}

class EmbeddingService {
  private client: OpenAI | null = null;
  private cache = new LRUCache<string, EmbeddingVector>(LRU_MAX_SIZE);
  private available = false;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey) {
      this.client = new OpenAI({ apiKey });
      this.available = true;
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  async embed(text: string): Promise<EmbeddingVector> {
    if (!this.available || !this.client) return [];

    const cacheKey = text.substring(0, 500);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    try {
      const response = await this.client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: text.substring(0, 8000),
        dimensions: EMBEDDING_DIMENSIONS,
      });

      const vector = response.data[0].embedding;
      this.cache.set(cacheKey, vector);
      return vector;
    } catch (err) {
      console.warn("[memory] Embedding call failed:", err instanceof Error ? err.message : err);
      return [];
    }
  }

  async embedBatch(texts: string[]): Promise<EmbeddingVector[]> {
    if (!this.available || !this.client || texts.length === 0) {
      return texts.map(() => []);
    }

    const results: EmbeddingVector[] = [];
    const uncachedIndices: number[] = [];
    const uncachedTexts: string[] = [];

    for (let i = 0; i < texts.length; i++) {
      const cacheKey = texts[i].substring(0, 500);
      const cached = this.cache.get(cacheKey);
      if (cached) {
        results[i] = cached;
      } else {
        uncachedIndices.push(i);
        uncachedTexts.push(texts[i].substring(0, 8000));
        results[i] = [];
      }
    }

    if (uncachedTexts.length === 0) return results;

    try {
      const response = await this.client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: uncachedTexts,
        dimensions: EMBEDDING_DIMENSIONS,
      });

      for (let j = 0; j < response.data.length; j++) {
        const vector = response.data[j].embedding;
        const originalIndex = uncachedIndices[j];
        results[originalIndex] = vector;
        this.cache.set(texts[originalIndex].substring(0, 500), vector);
      }
    } catch (err) {
      console.warn("[memory] Batch embedding call failed:", err instanceof Error ? err.message : err);
    }

    return results;
  }
}

// Singleton
let instance: EmbeddingService | null = null;

export function getEmbeddingService(): EmbeddingService {
  if (!instance) {
    instance = new EmbeddingService();
  }
  return instance;
}

export function cosineSimilarity(a: EmbeddingVector, b: EmbeddingVector): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export type { EmbeddingVector };
