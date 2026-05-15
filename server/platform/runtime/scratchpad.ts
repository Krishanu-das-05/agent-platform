import type { Finding } from "../types/runtime-types";

// ---------------------------------------------------------------------------
// Scratchpad Entry Types
// ---------------------------------------------------------------------------

export type ScratchpadEntryType =
  | "plan"
  | "tool_call"
  | "observation"
  | "hypothesis"
  | "dead_end"
  | "finding";

export interface ScratchpadEntry {
  type: ScratchpadEntryType;
  content: string;
  toolName?: string;
  rowCount?: number;
  confidence?: number;
  timestamp: Date;
}

// ---------------------------------------------------------------------------
// Scratchpad — Working memory for one task execution
// ---------------------------------------------------------------------------

const DEAD_END_THRESHOLD = 3;

export class Scratchpad {
  private entries: ScratchpadEntry[] = [];
  private deadEndTracker: Map<string, number> = new Map();

  add(entry: Omit<ScratchpadEntry, "timestamp">): void {
    this.entries.push({ ...entry, timestamp: new Date() });
  }

  addPlan(content: string): void {
    this.add({ type: "plan", content });
  }

  addToolCall(toolName: string, input: string): void {
    this.add({ type: "tool_call", content: input, toolName });
  }

  addObservation(content: string, toolName?: string, rowCount?: number): void {
    this.add({ type: "observation", content, toolName, rowCount });
  }

  addHypothesis(content: string, confidence?: number): void {
    this.add({ type: "hypothesis", content, confidence });
  }

  addFinding(content: string, confidence: number): void {
    this.add({ type: "finding", content, confidence });
  }

  trackDeadEnd(hypothesis: string): { isDeadEnd: boolean; hint: string | null } {
    const key = hypothesis.toLowerCase().trim().substring(0, 200);
    const count = (this.deadEndTracker.get(key) || 0) + 1;
    this.deadEndTracker.set(key, count);

    if (count >= DEAD_END_THRESHOLD) {
      this.add({
        type: "dead_end",
        content: `DEAD END: "${hypothesis}" has failed ${count} times. Try a fundamentally different approach.`,
      });
      return {
        isDeadEnd: true,
        hint: `This approach has failed ${count} times. Known dead ends: ${Array.from(this.deadEndTracker.entries()).filter(([, c]) => c >= DEAD_END_THRESHOLD).map(([k]) => k.substring(0, 80)).join("; ")}. Try a different angle.`,
      };
    }

    return { isDeadEnd: false, hint: null };
  }

  toReasoningContext(maxTokens: number = 16000): string {
    if (this.entries.length === 0) return "No prior observations yet.";

    const estimateTokens = (text: string) => Math.ceil(text.length / 4);

    const sections: string[] = [];
    let tokenCount = 0;

    const deadEnds = this.entries.filter((e) => e.type === "dead_end");
    if (deadEnds.length > 0) {
      const deadEndSection = "## Dead Ends (DO NOT retry these)\n" +
        deadEnds.map((e) => `- ${e.content}`).join("\n");
      sections.push(deadEndSection);
      tokenCount += estimateTokens(deadEndSection);
    }

    const findings = this.entries.filter((e) => e.type === "finding");
    if (findings.length > 0) {
      const findingsSection = "## Confirmed Findings\n" +
        findings.map((e) => `- [conf=${e.confidence?.toFixed(2) || "?"}] ${e.content}`).join("\n");
      sections.push(findingsSection);
      tokenCount += estimateTokens(findingsSection);
    }

    const recentEntries = this.entries
      .filter((e) => e.type !== "dead_end" && e.type !== "finding")
      .slice(-10);

    const recentSection = "## Recent Activity\n" +
      recentEntries.map((e) => {
        const prefix = e.type === "plan" ? "PLAN" :
          e.type === "tool_call" ? `TOOL[${e.toolName}]` :
          e.type === "observation" ? `OBS${e.rowCount !== undefined ? `[${e.rowCount} rows]` : ""}` :
          e.type === "hypothesis" ? "HYPO" : e.type.toUpperCase();
        const maxLen = e.type === "observation" ? 12000 : 300;
        return `- ${prefix}: ${e.content.substring(0, maxLen)}`;
      }).join("\n");

    if (tokenCount + estimateTokens(recentSection) <= maxTokens) {
      sections.push(recentSection);
      tokenCount += estimateTokens(recentSection);
    }

    const olderEntries = this.entries
      .filter((e) => e.type !== "dead_end" && e.type !== "finding")
      .slice(0, -10);

    if (olderEntries.length > 0) {
      const oldSummary = `## Earlier Steps (${olderEntries.length} entries summarized)\n` +
        `- ${olderEntries.filter((e) => e.type === "tool_call").length} tool calls executed\n` +
        `- ${olderEntries.filter((e) => e.type === "observation").length} observations recorded\n` +
        `- ${olderEntries.filter((e) => e.type === "hypothesis").length} hypotheses tested`;

      if (tokenCount + estimateTokens(oldSummary) <= maxTokens) {
        sections.unshift(oldSummary);
      }
    }

    return sections.join("\n\n");
  }

  extractFindings(): Finding[] {
    return this.entries
      .filter((e) => e.type === "finding")
      .map((e) => ({
        type: "data_point" as const,
        content: e.content,
        confidence: e.confidence || 0.5,
        supportingQueries: this.entries
          .filter((t) => t.type === "tool_call")
          .map((t) => t.content)
          .slice(-5),
      }));
  }

  getEntryCount(): number {
    return this.entries.length;
  }

  getLastEntry(): ScratchpadEntry | null {
    return this.entries[this.entries.length - 1] || null;
  }

  hasDeadEnds(): boolean {
    return this.entries.some((e) => e.type === "dead_end");
  }

  getObservationCount(): number {
    return this.entries.filter((e) => e.type === "observation").length;
  }

  clear(): void {
    this.entries = [];
    this.deadEndTracker.clear();
  }

  serialize(): ScratchpadEntry[] {
    return [...this.entries];
  }

  static deserialize(entries: ScratchpadEntry[]): Scratchpad {
    const pad = new Scratchpad();
    pad.entries = entries.map((e) => ({
      ...e,
      timestamp: new Date(e.timestamp),
    }));
    return pad;
  }
}
