import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { query } from "../../db/connection";

interface SkillWriterEvent {
  type: string;
  status: string;
  name?: string;
  action?: string;
  error?: string;
}

function emitWriter(config: Record<string, unknown>, event: SkillWriterEvent) {
  const writer = config?.writer as ((ev: SkillWriterEvent) => void) | undefined;
  if (typeof writer === "function") {
    writer(event);
  }
}

const SKILL_NAME_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_SKILL_NAME_LENGTH = 64;

function normalizeSkillName(raw: string): string {
  let name = raw
    .toLowerCase()
    .trim()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  if (name.length > MAX_SKILL_NAME_LENGTH) {
    name = name.slice(0, MAX_SKILL_NAME_LENGTH).replace(/-+$/, "");
  }
  return name;
}

function validateSkillName(name: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeSkillName(name);
  if (!normalized) {
    return { valid: false, normalized, error: "Skill name is empty after normalization. Provide a name with alphanumeric characters." };
  }
  if (!SKILL_NAME_REGEX.test(normalized)) {
    return { valid: false, normalized, error: `Normalized name '${normalized}' is still invalid. Use lowercase alphanumeric with single hyphens (e.g. 'station-320-patterns').` };
  }
  return { valid: true, normalized };
}

export const saveUserSkill = tool(
  async ({ name, description, content }, config): Promise<string> => {
    const runtimeConfig = (config as unknown as Record<string, unknown>) || {};
    const ctx = runtimeConfig?.context as Record<string, unknown> | undefined;
    const userId = (ctx?.userId as string) || "anonymous";

    const validation = validateSkillName(name);
    if (!validation.valid) {
      return JSON.stringify({
        success: false,
        error: validation.error,
        originalName: name,
      });
    }
    const skillName = validation.normalized;

    try {
      const existing = await query<{ id: number }>(
        `SELECT id FROM deep_user_skills WHERE user_id = $1 AND name = $2`,
        [userId, skillName]
      );

      if (existing.rows.length > 0) {
        const skillId = existing.rows[0].id;
        await query(
          `UPDATE deep_user_skills SET description = $1, content = $2, updated_at = NOW() WHERE id = $3`,
          [description, content, skillId]
        );
        emitWriter(runtimeConfig, { type: "skill_saved", status: "complete", name: skillName, action: "updated" });
        return JSON.stringify({
          success: true,
          action: "updated",
          skillId,
          name: skillName,
          userId,
        });
      }

      const inserted = await query<{ id: number }>(
        `INSERT INTO deep_user_skills (user_id, name, description, content, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW()) RETURNING id`,
        [userId, skillName, description, content]
      );
      emitWriter(runtimeConfig, { type: "skill_saved", status: "complete", name: skillName, action: "created" });

      return JSON.stringify({
        success: true,
        action: "created",
        skillId: inserted.rows[0].id,
        name: skillName,
        userId,
      });
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to save skill";
      return JSON.stringify({
        success: false,
        error: errorMsg,
      });
    }
  },
  {
    name: "save_user_skill",
    description:
      "Save a user-created skill (learned pattern or rule) for future use. " +
      "Skills are stored per-user and can be loaded in future conversations. " +
      "Use this when the user teaches you something new or when you discover a useful pattern.",
    schema: z.object({
      name: z
        .string()
        .describe("Short unique name for the skill. Must be lowercase alphanumeric with single hyphens, no leading/trailing hyphens, max 64 chars (e.g. 'station-320-patterns'). Invalid names will be auto-normalized."),
      description: z
        .string()
        .describe("1-2 sentence description of what this skill teaches"),
      content: z
        .string()
        .describe("The full skill content in markdown format"),
    }),
  },
);
