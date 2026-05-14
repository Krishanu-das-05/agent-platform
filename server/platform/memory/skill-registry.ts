import * as fs from "fs";
import * as path from "path";
import { v4 as uuidv4 } from "uuid";
import { getEmbeddingService, cosineSimilarity } from "./embedding-service";
import type { EmbeddingVector } from "./embedding-service";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[]; rowCount: number }>;

export interface SkillRow {
  id: string;
  name: string;
  description: string;
  content: string;
  type: string;
  domain: string;
  version: number;
  is_active: boolean;
  created_by: string;
  use_count: number;
  accuracy_feedback: number | null;
  corroboration_count: number;
  last_used_at: string | null;
  tags: string[];
  embedding: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// SkillRegistry
// ---------------------------------------------------------------------------

export class SkillRegistry {
  private queryFn: QueryFn;
  private domain: string;

  constructor(queryFn: QueryFn, domain: string) {
    this.queryFn = queryFn;
    this.domain = domain;
  }

  async seedFromDirectory(skillsDir: string): Promise<number> {
    if (!fs.existsSync(skillsDir)) return 0;

    const files = fs.readdirSync(skillsDir).filter((f) => f.endsWith(".md"));
    let seeded = 0;

    for (const file of files) {
      const filePath = path.join(skillsDir, file);
      const content = fs.readFileSync(filePath, "utf-8");
      const { name, description, type, tags } = this.parseSkillFrontmatter(content, file);

      const existing = await this.queryFn<{ id: string }>(
        `SELECT id FROM skills_v2 WHERE name = $1 AND domain = $2 LIMIT 1`,
        [name, this.domain]
      );

      if (existing.rows.length === 0) {
        const embeddingService = getEmbeddingService();
        const embedding = await embeddingService.embed(`${name} ${description} ${content.substring(0, 2000)}`);
        const embeddingStr = embedding.length > 0 ? JSON.stringify(embedding) : null;

        await this.queryFn(
          `INSERT INTO skills_v2 (id, name, description, content, type, domain, version, is_active, created_by, tags, embedding)
           VALUES ($1, $2, $3, $4, $5, $6, 1, true, 'system', $7, $8)`,
          [uuidv4(), name, description, content, type, this.domain, JSON.stringify(tags), embeddingStr]
        );
        seeded++;
      }
    }

    if (seeded > 0) {
      console.log(`[memory] Seeded ${seeded} skills from ${skillsDir}`);
    }
    return seeded;
  }

  async getRelevant(queryText: string, limit: number = 5): Promise<SkillRow[]> {
    try {
      const embeddingService = getEmbeddingService();
      const queryEmbedding = await embeddingService.embed(queryText);

      if (queryEmbedding.length === 0) {
        return this.getMostUsedSkills(limit);
      }

      const result = await this.queryFn<SkillRow>(
        `SELECT * FROM skills_v2
         WHERE domain = $1 AND is_active = true
         ORDER BY use_count DESC
         LIMIT 30`,
        [this.domain]
      );

      if (result.rows.length === 0) return [];

      const scored = result.rows
        .map((row) => {
          const rowEmbedding = this.parseEmbedding(row.embedding);
          const similarity = cosineSimilarity(queryEmbedding, rowEmbedding);
          return { row, similarity };
        })
        .filter((s) => s.similarity > 0.25)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit);

      return scored.map((s) => s.row);
    } catch (err) {
      console.warn("[memory] getRelevant skills failed:", err instanceof Error ? err.message : err);
      return [];
    }
  }

  async getAll(limit: number = 50): Promise<SkillRow[]> {
    try {
      const result = await this.queryFn<SkillRow>(
        `SELECT * FROM skills_v2 WHERE domain = $1 AND is_active = true
         ORDER BY use_count DESC, created_at DESC LIMIT $2`,
        [this.domain, limit]
      );
      return result.rows;
    } catch {
      return [];
    }
  }

  async recordUsage(skillId: string): Promise<void> {
    try {
      await this.queryFn(
        `UPDATE skills_v2 SET use_count = use_count + 1, last_used_at = NOW() WHERE id = $1`,
        [skillId]
      );
    } catch {}
  }

  async promoteInsightToSkill(insightId: string): Promise<string | null> {
    try {
      const insightResult = await this.queryFn<{
        id: string; title: string; summary: string; content: string;
        insight_type: string; tags: string[]; embedding: string | null;
      }>(
        `SELECT id, title, summary, content, insight_type, tags, embedding
         FROM insight_vault WHERE id = $1`,
        [insightId]
      );

      if (insightResult.rows.length === 0) return null;
      const insight = insightResult.rows[0];

      const skillId = uuidv4();
      await this.queryFn(
        `INSERT INTO skills_v2 (id, name, description, content, type, domain, version, is_active, created_by, tags, embedding)
         VALUES ($1, $2, $3, $4, $5, $6, 1, true, 'insight_promotion', $7, $8)`,
        [
          skillId,
          insight.title.substring(0, 100),
          insight.summary,
          insight.content,
          "learned",
          this.domain,
          JSON.stringify(insight.tags || []),
          insight.embedding,
        ]
      );

      await this.queryFn(
        `UPDATE insight_vault SET verification_status = 'promoted' WHERE id = $1`,
        [insightId]
      );

      return skillId;
    } catch (err) {
      console.warn("[memory] promoteInsightToSkill failed:", err instanceof Error ? err.message : err);
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  private async getMostUsedSkills(limit: number): Promise<SkillRow[]> {
    try {
      const result = await this.queryFn<SkillRow>(
        `SELECT * FROM skills_v2 WHERE domain = $1 AND is_active = true
         ORDER BY use_count DESC, created_at DESC LIMIT $2`,
        [this.domain, limit]
      );
      return result.rows;
    } catch {
      return [];
    }
  }

  private parseSkillFrontmatter(content: string, filename: string): {
    name: string; description: string; type: string; tags: string[];
  } {
    const defaultName = filename.replace(/\.md$/, "").replace(/[-_]/g, " ");
    let name = defaultName;
    let description = "";
    let type = "domain_guide";
    let tags: string[] = [];

    const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
    if (fmMatch) {
      const fm = fmMatch[1];
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const descMatch = fm.match(/^description:\s*(.+)$/m);
      const typeMatch = fm.match(/^type:\s*(.+)$/m);
      const tagsMatch = fm.match(/^tags:\s*\[(.+)\]$/m);

      if (nameMatch) name = nameMatch[1].trim();
      if (descMatch) description = descMatch[1].trim();
      if (typeMatch) type = typeMatch[1].trim();
      if (tagsMatch) tags = tagsMatch[1].split(",").map((t) => t.trim().replace(/['"]/g, ""));
    }

    if (!description) {
      const firstLine = content.replace(/^---[\s\S]*?---\n*/, "").split("\n").find((l) => l.trim().length > 10);
      description = firstLine?.substring(0, 200) || `Domain skill: ${name}`;
    }

    return { name, description, type, tags };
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
