import { useMemo } from "react";
import type { ReasoningEntry } from "@/lib/deep-agent-context";

export interface ThinkingStep {
  id: string;
  title: string;
  agent: string | null;
  timestamp: number;
}

export function extractThinkingSteps(entries: ReasoningEntry[]): ThinkingStep[] {
  const steps: ThinkingStep[] = [];
  const boldPattern = /\*\*([^*]+)\*\*/g;

  for (const entry of entries) {
    if (entry.isSeparator) continue;

    let foundBold = false;
    let match: RegExpExecArray | null;
    boldPattern.lastIndex = 0;
    while ((match = boldPattern.exec(entry.content)) !== null) {
      const title = match[1].trim();
      if (title.length > 2 && title.length < 200) {
        steps.push({
          id: `step-${entry.id}-${match.index}`,
          title,
          agent: entry.agent,
          timestamp: entry.timestamp,
        });
        foundBold = true;
      }
    }

    if (!foundBold && entry.content.trim().length > 0) {
      const raw = entry.content.trim().replace(/\n+/g, " ");
      const title = raw.length > 80 ? raw.slice(0, 77) + "..." : raw;
      steps.push({
        id: `step-${entry.id}-fallback`,
        title,
        agent: entry.agent,
        timestamp: entry.timestamp,
      });
    }
  }

  return steps;
}

export function useThinkingSteps(entries: ReasoningEntry[], maxSteps?: number): ThinkingStep[] {
  return useMemo(() => {
    const all = extractThinkingSteps(entries);
    if (maxSteps && all.length > maxSteps) {
      return all.slice(-maxSteps);
    }
    return all;
  }, [entries, maxSteps]);
}

export function renderBoldMarkdown(text: string): (string | { bold: true; text: string })[] {
  const parts: (string | { bold: true; text: string })[] = [];
  const pattern = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    parts.push({ bold: true, text: match[1] });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export const TOOL_DISPLAY_NAMES: Record<string, string> = {
  execute_screw_sql: "Querying screw data",
  execute_kpi_sql: "Querying KPI data",
  execute_downtime_sql: "Querying downtime data",
  execute_sql: "Running database query",
  executeDeepSql: "Running database query",
  execute_deep_sql: "Running database query",
  execute_production_sql: "Querying production data",
  execute_quality_sql: "Querying quality data",
  execute_oee_sql: "Querying OEE data",
  write_todos: "Updating investigation plan",
  read_file: "Reading file",
  write_file: "Saving results",
  task: "Running task",
  delegate: "Delegating to specialist",
  search: "Searching",
  calculate: "Calculating",
  analyze: "Analyzing data",
  lookup_fault_code: "Looking up fault code",
  lookupFaultCode: "Looking up fault code",
  save_user_skill: "Saving skill",
  saveUserSkill: "Saving skill",
  load_skill: "Loading skill",
  loadSkill: "Loading skill",
  grep: "Searching files",
  glob: "Finding files",
  ls: "Listing directory",
  read_todos: "Reading investigation plan",
  update_todo: "Updating investigation step",
  web_search: "Searching the web",
  fetch_url: "Fetching URL",
};

export function getToolDisplayName(toolName: string, rowCount?: number, args?: Record<string, unknown> | string): string {
  if (toolName === "read_file" || toolName === "load_skill") {
    let parsedArgs: Record<string, unknown> | undefined;
    if (typeof args === "string") {
      try { parsedArgs = JSON.parse(args); } catch {}
    } else {
      parsedArgs = args;
    }
    const pathVal = parsedArgs?.path;
    if (pathVal) {
      const pathStr = String(pathVal);
      const skillMatch = pathStr.match(/\/skills\/([^/]+)\/SKILL\.md$/);
      if (skillMatch) {
        return `Loading skill: ${skillMatch[1]}`;
      }
    }
  }

  if (toolName.startsWith("execute_")) {
    const tableName = toolName === "execute_kpi_sql" ? "KPI"
      : toolName === "execute_downtime_sql" ? "Downtime"
      : toolName === "execute_screw_sql" ? "Screw"
      : "SQL";
    let queryStr: string | undefined;
    if (typeof args === "string") {
      try { queryStr = (JSON.parse(args) as Record<string, unknown>)?.query as string; } catch { queryStr = args; }
    } else if (args && typeof args === "object") {
      queryStr = (args as Record<string, unknown>).query as string;
    }
    const parts: string[] = [];
    if (queryStr) {
      const lineMatch = queryStr.match(/band_to_display\s*=\s*'([^']+)'/i);
      if (lineMatch) parts.push(lineMatch[1]);
      const dateMatch = queryStr.match(/production_day\s*=\s*'([^']+)'/i)
        || queryStr.match(/measurement_date.*?'(\d{4}-\d{2}-\d{2})'/i);
      if (dateMatch) parts.push(dateMatch[1]);
    }
    const hint = parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
    const base = `${tableName} query${hint}`;
    if (rowCount != null) return `${base} · ${rowCount}r`;
    return base;
  }

  const displayName = TOOL_DISPLAY_NAMES[toolName] || toolName.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  if (rowCount != null) {
    return `${displayName} · ${rowCount} row${rowCount !== 1 ? "s" : ""}`;
  }
  return displayName;
}

export const AGENT_COLORS: Record<string, string> = {
  kpi_analyst: "bg-blue-500/15 text-blue-400 border-blue-400/30",
  downtime_analyst: "bg-amber-500/15 text-amber-400 border-amber-400/30",
  screwing_agent: "bg-green-500/15 text-green-400 border-green-400/30",
  "general-purpose": "bg-purple-500/15 text-purple-400 border-purple-400/30",
};

export const AGENT_LABELS: Record<string, string> = {
  kpi_analyst: "KPI",
  downtime_analyst: "Downtime",
  screwing_agent: "Screwing",
  "general-purpose": "General",
};

export function formatRelativeTime(ts: number): string {
  const delta = Math.round((Date.now() - ts) / 1000);
  if (delta < 2) return "just now";
  if (delta < 60) return `${delta}s ago`;
  return `${Math.floor(delta / 60)}m ago`;
}

export function ordinalSuffix(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
