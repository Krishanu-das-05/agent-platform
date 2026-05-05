import { DeepResponseSchema } from "../schemas/response";

export interface ThreadStateSummary {
  messageCount: number;
  roleCounts: { user: number; ai: number; tool: number; other: number };
  todosCount: number;
  hasStructuredResponse: boolean;
}

export function summarizeThreadState(state: unknown): ThreadStateSummary {
  const summary: ThreadStateSummary = {
    messageCount: 0,
    roleCounts: { user: 0, ai: 0, tool: 0, other: 0 },
    todosCount: 0,
    hasStructuredResponse: false,
  };

  if (!state || typeof state !== "object") return summary;
  const s = state as Record<string, unknown>;

  const vals = (s.values && typeof s.values === "object" ? s.values : s) as Record<string, unknown>;

  const messages = vals.messages as unknown[];
  if (Array.isArray(messages)) {
    summary.messageCount = messages.length;
    for (const msg of messages) {
      if (!msg || typeof msg !== "object") continue;
      const m = msg as Record<string, unknown>;
      const kwargs = (m.kwargs || m) as Record<string, unknown>;
      const role = kwargs.role || m.role || m.type;
      const id = m.id;
      const isAI = role === "assistant" || role === "ai" || m.type === "ai" ||
        (Array.isArray(id) && (id as string[]).some(s => s === "AIMessage"));
      const isTool = role === "tool" || m.type === "tool" ||
        (Array.isArray(id) && (id as string[]).some(s => s === "ToolMessage"));
      const isUser = role === "user" || role === "human" || m.type === "human";

      if (isUser) summary.roleCounts.user++;
      else if (isAI) summary.roleCounts.ai++;
      else if (isTool) summary.roleCounts.tool++;
      else summary.roleCounts.other++;
    }
  }

  const todos = vals.todos as unknown[];
  if (Array.isArray(todos)) {
    summary.todosCount = todos.length;
  }

  summary.hasStructuredResponse = !!(vals.structuredResponse || vals.structured_response);

  return summary;
}

export function extractStructuredResponse(state: unknown): unknown | null {
  if (!state || typeof state !== "object") return null;
  const s = state as Record<string, unknown>;

  if (s.values && typeof s.values === "object") {
    const vals = s.values as Record<string, unknown>;
    if (vals.structuredResponse) return vals.structuredResponse;
    if (vals.structured_response) return vals.structured_response;
  }

  if (s.structuredResponse) return s.structuredResponse;
  if (s.structured_response) return s.structured_response;

  return null;
}

export function tryParseStructuredFromContent(content: string | null): unknown | null {
  if (!content) return null;

  let jsonStr = content.trim();
  const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1].trim();
  }

  if (!jsonStr.startsWith("{")) {
    const firstBrace = jsonStr.indexOf("{");
    if (firstBrace > 0 && firstBrace < 200) {
      jsonStr = jsonStr.substring(firstBrace);
    } else {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(jsonStr);
    const result = DeepResponseSchema.safeParse(parsed);
    if (result.success) {
      return result.data;
    }

    console.warn(`[response-utils] Zod validation failed:`, result.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; "));

    if (parsed.summary && typeof parsed.summary === "string") {
      return {
        summary: parsed.summary,
        blocks: Array.isArray(parsed.blocks) ? parsed.blocks : undefined,
        confidence: parsed.confidence || undefined,
        followUpQuestions: Array.isArray(parsed.followUpQuestions)
          ? parsed.followUpQuestions
          : Array.isArray(parsed.follow_up_questions)
            ? parsed.follow_up_questions
            : undefined,
      };
    }
  } catch (e) {
    console.warn(`[response-utils] JSON parse failed (first 200 chars): "${jsonStr.substring(0, 200)}"`, e instanceof Error ? e.message : e);
  }

  return null;
}

function extractTextFromArrayContent(content: unknown[]): string | null {
  const textParts: string[] = [];
  for (const part of content) {
    if (!part || typeof part !== "object") continue;
    const p = part as Record<string, unknown>;
    if (p.type === "text" && typeof p.text === "string" && p.text.length > 0) {
      textParts.push(p.text);
    }
  }
  if (textParts.length > 0) return textParts.join("\n");

  const stringParts: string[] = [];
  for (const part of content) {
    if (typeof part === "string" && part.length > 0) {
      stringParts.push(part);
    }
  }
  if (stringParts.length > 0) return stringParts.join("\n");

  return null;
}

export function extractLastAIContent(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const s = state as Record<string, unknown>;

  let messages: unknown[] | undefined;
  if (s.values && typeof s.values === "object") {
    messages = (s.values as Record<string, unknown>).messages as unknown[];
  } else if (Array.isArray(s.messages)) {
    messages = s.messages;
  }

  if (!messages || !Array.isArray(messages)) return null;

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i] as Record<string, unknown>;
    const kwargs = (msg.kwargs || msg) as Record<string, unknown>;
    const role = kwargs.role || msg.role || msg.type;
    const content = kwargs.content || msg.content;

    const isAI =
      role === "assistant" || role === "ai" || msg.type === "ai" ||
      (msg._getType && typeof msg._getType === "function" && (msg._getType as () => string)() === "ai") ||
      (msg.id && Array.isArray(msg.id) && (msg.id as string[]).some(s => s === "AIMessage"));

    if (!isAI) continue;

    if (typeof content === "string" && content.length > 0) {
      return content;
    }

    if (Array.isArray(content)) {
      const extracted = extractTextFromArrayContent(content);
      if (extracted) return extracted;
    }
  }

  return null;
}
