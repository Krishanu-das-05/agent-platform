import { v4 as uuidv4 } from "uuid";
import { getEmbeddingService, cosineSimilarity } from "./embedding-service";
import type { EmbeddingVector } from "./embedding-service";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

export interface InsightRow {
  id: string;
  title: string;
  summary: string;
  content: string;
  insight_type: string;
  domain: string;
  affected_stations: string[];
  affected_shifts: string[];
  source_tasks: string[];
  evidence_strength: string;
  first_observed_at: string;
  last_corroborated_at: string | null;
  corroboration_count: number;
  verification_status: string;
  is_evergreen: boolean;
  tags: string[];
  embedding: string | null;
  created_at: string;
}

export interface ExtractedInsight {
  title: string;
  summary: string;
  content: string;
  insightType: string;
  domain: string;
  affectedStations?: string[];
  affectedShifts?: string[];
  tags?: string[];
}

const DEDUP_SIMILARITY_THRESHOLD = 0.85;
const PROMOTION_MIN_CORROBORATION = 3;
const PROMOTION_MIN_CONFIDENCE = 0.75;

// ---------------------------------------------------------------------------
// InsightVault
// ---------------------------------------------------------------------------

export class InsightVault {
  private queryFn: QueryFn;
  private domain: string;

  constructor(queryFn: QueryFn, domain: string) {
    this.queryFn = queryFn;
    this.domain = domain;
  }

  async extractAndStore(
    taskId: string,
    findings: Array<{ content: string; confidence: number; type: string }>,
    objective: string
  ): Promise<void> {
    try {
      const highConfFindings = findings.filter((f) => f.confidence >= 0.7);
      if (highConfFindings.length === 0) return;

      const embeddingService = getEmbeddingService();
      const textsToEmbed = highConfFindings.map((f) => f.content);
      const embeddings = await embeddingService.embedBatch(textsToEmbed);

      for (let i = 0; i < highConfFindings.length; i++) {
        const finding = highConfFindings[i];
        const embedding = embeddings[i];

        const existingMatch = await this.findDuplicate(finding.content, embedding);

        if (existingMatch) {
          await this.corroborate(existingMatch.id, taskId);
        } else {
          await this.insertInsight({
            title: this.generateTitle(finding.content),
            summary: finding.content.substring(0, 300),
            content: finding.content,
            insightType: finding.type,
            domain: this.domain,
            tags: [],
          }, taskId, embedding);
        }
      }
    } catch (err) {
      console.warn("[insight-vault] extractAndStore failed (non-fatal):", err instanceof Error ? err.message : err);
    }
  }

  async getRelevant(queryText: string, limit: number = 5): Promise<InsightRow[]> {
    try {
      const embeddingService = getEmbeddingService();
      const queryEmbedding = await embeddingService.embed(queryText);

      if (queryEmbedding.length === 0) {
        return this.getRecentInsights(limit);
      }

      const result = await this.queryFn<InsightRow>(
        `SELECT * FROM insight_vault
         WHERE domain = $1 AND verification_status != 'rejected'
         AND (valid_until IS NULL OR valid_until > NOW())
         ORDER BY last_corroborated_at DESC NULLS LAST
         LIMIT 50`,
        [this.domain]
      );

      if (result.rows.length === 0) return [];

      const scored = result.rows
        .map((row) => {
          const rowEmbedding = this.parseEmbedding(row.embedding);
          const similarity = cosineSimilarity(queryEmbedding, rowEmbedding);
          return { row, similarity };
        })
        .filter((s) => s.similarity > 0.3)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit);

      return scored.map((s) => s.row);
    } catch (err) {
      console.warn("[insight-vault] getRelevant failed (non-fatal):", err instanceof Error ? err.message : err);
      return [];
    }
  }

  async getAll(limit: number = 50): Promise<InsightRow[]> {
    try {
      const result = await this.queryFn<InsightRow>(
        `SELECT * FROM insight_vault WHERE domain = $1
         ORDER BY created_at DESC LIMIT $2`,
        [this.domain, limit]
      );
      return result.rows;
    } catch {
      return [];
    }
  }

  async getPromotionCandidates(): Promise<InsightRow[]> {
    try {
      const result = await this.queryFn<InsightRow>(
        `SELECT * FROM insight_vault
         WHERE domain = $1
         AND verification_status = 'pending'
         AND corroboration_count >= $2
         ORDER BY corroboration_count DESC
         LIMIT 20`,
        [this.domain, PROMOTION_MIN_CORROBORATION]
      );
      return result.rows;
    } catch {
      return [];
    }
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  private async findDuplicate(
    content: string,
    embedding: EmbeddingVector
  ): Promise<{ id: string } | null> {
    if (embedding.length === 0) return null;

    try {
      const result = await this.queryFn<{ id: string; embedding: string }>(
        `SELECT id, embedding FROM insight_vault
         WHERE domain = $1 AND verification_status != 'rejected'
         AND embedding IS NOT NULL
         LIMIT 100`,
        [this.domain]
      );

      for (const row of result.rows) {
        const rowEmbedding = this.parseEmbedding(row.embedding);
        if (rowEmbedding.length === 0) continue;
        const similarity = cosineSimilarity(embedding, rowEmbedding);
        if (similarity >= DEDUP_SIMILARITY_THRESHOLD) {
          return { id: row.id };
        }
      }
    } catch {}

    return null;
  }

  private async corroborate(insightId: string, taskId: string): Promise<void> {
    await this.queryFn(
      `UPDATE insight_vault
       SET corroboration_count = corroboration_count + 1,
           last_corroborated_at = NOW(),
           source_tasks = source_tasks || $2::jsonb
       WHERE id = $1`,
      [insightId, JSON.stringify([taskId])]
    );
  }

  private async insertInsight(
    insight: ExtractedInsight,
    taskId: string,
    embedding: EmbeddingVector
  ): Promise<void> {
    const embeddingStr = embedding.length > 0 ? JSON.stringify(embedding) : null;

    await this.queryFn(
      `INSERT INTO insight_vault
       (id, title, summary, content, insight_type, domain, affected_stations, affected_shifts,
        source_tasks, evidence_strength, tags, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        uuidv4(),
        insight.title,
        insight.summary,
        insight.content,
        insight.insightType,
        insight.domain,
        JSON.stringify(insight.affectedStations || []),
        JSON.stringify(insight.affectedShifts || []),
        JSON.stringify([taskId]),
        "weak",
        JSON.stringify(insight.tags || []),
        embeddingStr,
      ]
    );
  }

  private async getRecentInsights(limit: number): Promise<InsightRow[]> {
    try {
      const result = await this.queryFn<InsightRow>(
        `SELECT * FROM insight_vault
         WHERE domain = $1 AND verification_status != 'rejected'
         AND (valid_until IS NULL OR valid_until > NOW())
         ORDER BY corroboration_count DESC, created_at DESC
         LIMIT $2`,
        [this.domain, limit]
      );
      return result.rows;
    } catch {
      return [];
    }
  }

  private generateTitle(content: string): string {
    const firstSentence = content.split(/[.!?]/)[0]?.trim() || content.substring(0, 80);
    return firstSentence.substring(0, 120);
  }

  private parseEmbedding(raw: string | null): EmbeddingVector {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "number") {
        return parsed;
      }
    } catch {}
    return [];
  }
}
