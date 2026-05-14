import type { ToolDefinition, ToolResult } from "../types/runtime-types";

// ---------------------------------------------------------------------------
// Tool Registry — Dynamic tool loading + embedding-based retrieval
// ---------------------------------------------------------------------------

export class ToolRegistry {
  private tools: Map<string, ToolDefinition> = new Map();
  private embeddings: Map<string, number[]> = new Map();
  private embeddingFn: ((text: string) => Promise<number[]>) | null = null;
  private persistEmbedding: ((toolName: string, description: string, domain: string, embedding: number[]) => Promise<void>) | null = null;

  setEmbeddingFunction(fn: (text: string) => Promise<number[]>): void {
    this.embeddingFn = fn;
  }

  setPersistFunction(fn: (toolName: string, description: string, domain: string, embedding: number[]) => Promise<void>): void {
    this.persistEmbedding = fn;
  }

  async register(tool: ToolDefinition): Promise<void> {
    this.tools.set(tool.name, tool);

    if (this.embeddingFn) {
      try {
        const embedding = await this.embeddingFn(
          `${tool.name}: ${tool.description}`
        );
        this.embeddings.set(tool.name, embedding);

        if (this.persistEmbedding) {
          await this.persistEmbedding(tool.name, tool.description, tool.domain, embedding).catch(() => {});
        }
      } catch (err) {
        console.warn(`[tool-registry] Failed to embed tool "${tool.name}":`, err);
      }
    }
  }

  async retrieveRelevant(
    queryText: string,
    agentId: string,
    k: number = 8
  ): Promise<ToolDefinition[]> {
    const agentTools = Array.from(this.tools.values()).filter(
      (t) => t.allowedAgents.length === 0 || t.allowedAgents.includes(agentId)
    );

    if (!this.embeddingFn || this.embeddings.size === 0) {
      return agentTools.slice(0, k);
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await this.embeddingFn(queryText);
    } catch {
      return agentTools.slice(0, k);
    }

    const scored = agentTools
      .map((tool) => {
        const toolEmb = this.embeddings.get(tool.name);
        if (!toolEmb) return { tool, score: 0 };
        return { tool, score: cosineSimilarity(queryEmbedding, toolEmb) };
      })
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, k).map((s) => s.tool);
  }

  getByDomain(domain: string): ToolDefinition[] {
    return Array.from(this.tools.values()).filter((t) => t.domain === domain);
  }

  getByName(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  getAllForAgent(agentId: string): ToolDefinition[] {
    return Array.from(this.tools.values()).filter(
      (t) => t.allowedAgents.length === 0 || t.allowedAgents.includes(agentId)
    );
  }

  getAll(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  getCount(): number {
    return this.tools.size;
  }
}

// ---------------------------------------------------------------------------
// Cosine Similarity
// ---------------------------------------------------------------------------

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;
  return dotProduct / denominator;
}

// ---------------------------------------------------------------------------
// Singleton Registry Instance
// ---------------------------------------------------------------------------

let registryInstance: ToolRegistry | null = null;

export function getToolRegistry(): ToolRegistry {
  if (!registryInstance) {
    registryInstance = new ToolRegistry();
  }
  return registryInstance;
}
