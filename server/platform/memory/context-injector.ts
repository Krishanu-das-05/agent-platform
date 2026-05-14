import type { InsightRow } from "./insight-vault";
import type { SkillRow } from "./skill-registry";
import { InsightVault } from "./insight-vault";
import { SkillRegistry } from "./skill-registry";

// ---------------------------------------------------------------------------
// ContextInjector — Builds memory context for system prompt injection
// ---------------------------------------------------------------------------

const MAX_CONTEXT_TOKENS = 2000;
const TOKEN_ESTIMATE_RATIO = 4; // ~4 chars per token

export interface MemoryContext {
  skills: SkillRow[];
  insights: InsightRow[];
  formattedPrompt: string;
}

export class ContextInjector {
  private vault: InsightVault;
  private registry: SkillRegistry;

  constructor(vault: InsightVault, registry: SkillRegistry) {
    this.vault = vault;
    this.registry = registry;
  }

  async buildContext(objective: string): Promise<MemoryContext> {
    try {
      const [skills, insights] = await Promise.all([
        this.registry.getRelevant(objective, 3),
        this.vault.getRelevant(objective, 3),
      ]);

      const formattedPrompt = this.formatForPrompt(skills, insights);

      return { skills, insights, formattedPrompt };
    } catch {
      return { skills: [], insights: [], formattedPrompt: "" };
    }
  }

  private formatForPrompt(skills: SkillRow[], insights: InsightRow[]): string {
    if (skills.length === 0 && insights.length === 0) return "";

    const sections: string[] = [];
    let tokenBudget = MAX_CONTEXT_TOKENS;

    if (skills.length > 0) {
      const skillSection = this.formatSkills(skills, tokenBudget);
      if (skillSection) {
        sections.push(skillSection);
        tokenBudget -= Math.ceil(skillSection.length / TOKEN_ESTIMATE_RATIO);
      }
    }

    if (insights.length > 0 && tokenBudget > 200) {
      const insightSection = this.formatInsights(insights, tokenBudget);
      if (insightSection) {
        sections.push(insightSection);
      }
    }

    if (sections.length === 0) return "";

    return `\n\n## Institutional Memory\n${sections.join("\n\n")}`;
  }

  private formatSkills(skills: SkillRow[], maxTokens: number): string | null {
    const header = "### Relevant Domain Skills";
    let content = header;
    const maxChars = maxTokens * TOKEN_ESTIMATE_RATIO;

    for (const skill of skills) {
      const snippet = skill.content.substring(0, 600).replace(/^---[\s\S]*?---\n*/, "");
      const entry = `\n**${skill.name}** (used ${skill.use_count}x)\n${snippet}`;
      if (content.length + entry.length > maxChars) break;
      content += entry;
    }

    return content.length > header.length ? content : null;
  }

  private formatInsights(insights: InsightRow[], maxTokens: number): string | null {
    const header = "### Known Insights";
    let content = header;
    const maxChars = maxTokens * TOKEN_ESTIMATE_RATIO;

    for (const insight of insights) {
      const strength = insight.corroboration_count >= 3 ? "strong" : "moderate";
      const entry = `\n- [${strength}] ${insight.summary}`;
      if (content.length + entry.length > maxChars) break;
      content += entry;
    }

    return content.length > header.length ? content : null;
  }
}
