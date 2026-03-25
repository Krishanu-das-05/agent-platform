import { createModel } from "../config/models";
import { DeepResponseSchema, type DeepResponse } from "../schemas/response";
import type { ResponseBlockSchema } from "../schemas/response";
import type { z } from "zod";

const MAX_SUBAGENT_TOKENS = 8000;

type ResponseBlock = z.infer<typeof ResponseBlockSchema>;

interface CompletedSubagent {
  name: string;
  result: string;
}

interface IncompleteSubagent {
  name: string;
  reason: string;
}

interface PartialResults {
  question: string;
  completed: CompletedSubagent[];
  incomplete: IncompleteSubagent[];
}

interface CheckpointMessage {
  constructor?: { name: string };
  _type?: string;
  type?: string;
  role?: string;
  content?: string | unknown;
  tool_calls?: Array<{ id: string; name: string; type?: string; args: unknown }>;
  additional_kwargs?: { tool_calls?: Array<{ id: string; name: string; type?: string; args: unknown }> };
  tool_call_id?: string;
}

interface CheckpointState {
  values?: { messages?: CheckpointMessage[] };
  messages?: CheckpointMessage[];
}

function truncateToTokenEstimate(text: string, maxTokens: number): string {
  const charLimit = maxTokens * 4;
  if (text.length <= charLimit) return text;
  return text.substring(0, charLimit) + "\n... [truncated]";
}

function extractSubagentName(args: Record<string, unknown>): string {
  return (args.subagent_type as string)
    || (args.agent as string)
    || (args.name as string)
    || "unknown";
}

export function extractPartialResults(state: CheckpointState): PartialResults {
  const messages = state?.values?.messages || state?.messages || [];
  let question = "";
  const completed: CompletedSubagent[] = [];
  const pendingToolCalls = new Map<string, string>();

  for (const msg of messages) {
    const msgType = msg?.constructor?.name || msg?._type || msg?.type || "";

    if (msgType === "HumanMessage" || msg?.role === "user" || msg?.type === "human") {
      const content = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);
      if (content.trim()) {
        question = content;
      }
    }

    if (msgType === "AIMessage" || msg?.type === "ai" || msg?.role === "assistant") {
      const toolCalls = msg.tool_calls || msg.additional_kwargs?.tool_calls || [];
      for (const tc of toolCalls) {
        try {
          if (tc.name === "task" || tc.type === "task") {
            let args: Record<string, unknown> = {};
            try {
              args = typeof tc.args === "string" ? JSON.parse(tc.args as string) : (tc.args as Record<string, unknown> || {});
            } catch {
              args = {};
            }
            const subagentName = extractSubagentName(args);
            pendingToolCalls.set(tc.id, subagentName);
          }
        } catch {
          continue;
        }
      }
    }

    if (msgType === "ToolMessage" || msg?.type === "tool" || msg?.role === "tool") {
      const tcId = msg.tool_call_id;
      if (tcId && pendingToolCalls.has(tcId)) {
        const subagentName = pendingToolCalls.get(tcId)!;
        const content = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);
        completed.push({ name: subagentName, result: content });
        pendingToolCalls.delete(tcId);
      }
    }
  }

  const incomplete: IncompleteSubagent[] = [];
  for (const [, name] of pendingToolCalls) {
    incomplete.push({ name, reason: "still running when investigation was stopped" });
  }

  return { question: question || "Unknown question", completed, incomplete };
}

export async function synthesizePartialResponse(
  question: string,
  completed: CompletedSubagent[],
  incomplete: IncompleteSubagent[]
): Promise<DeepResponse> {
  if (completed.length === 0) {
    return {
      summary: "The investigation was interrupted before any analysis could complete. Please try again, possibly with a more specific question.",
      blocks: [
        {
          type: "text",
          content: incomplete.length > 0
            ? `The following analyses were still in progress: ${incomplete.map(i => i.name).join(", ")}. Consider retrying with a narrower scope.`
            : "No analysis results were available.",
        },
      ],
      confidence: "low",
      followUpQuestions: ["Can you retry the analysis?", "Can you focus on a specific area?"],
    };
  }

  const truncatedResults = completed.map(c => ({
    name: c.name,
    result: truncateToTokenEstimate(c.result, MAX_SUBAGENT_TOKENS),
  }));

  const prompt = `You are synthesizing partial results from a deep investigation. The user asked: "${question}"

The following analyses completed successfully:
${truncatedResults.map(c => `### ${c.name}\n${c.result}`).join("\n\n")}

${incomplete.length > 0 ? `The following analyses were still in progress and could not be included:\n${incomplete.map(i => `- ${i.name}: ${i.reason}`).join("\n")}` : ""}

Synthesize these partial results into a coherent response. Note which analyses are missing and how that limits the conclusions. Be clear about what IS known from the completed analyses.`;

  try {
    const model = createModel("summarizer");
    const structured = model.withStructuredOutput(DeepResponseSchema);
    const result = await Promise.race([
      structured.invoke(prompt),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Synthesis timeout")), 30000)),
    ]);
    return result as DeepResponse;
  } catch (primaryErr) {
    console.warn("[salvage] Primary synthesis failed, trying fallback model:", primaryErr);
    try {
      const fallbackModel = createModel("summarizer", { modelOverride: "gpt-4.1" });
      const structured = fallbackModel.withStructuredOutput(DeepResponseSchema);
      const result = await Promise.race([
        structured.invoke(prompt),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Fallback synthesis timeout")), 30000)),
      ]);
      return result as DeepResponse;
    } catch (fallbackErr) {
      console.warn("[salvage] Fallback synthesis failed, using text extraction:", fallbackErr);
      return buildSalvageTextFallback(completed, incomplete);
    }
  }
}

export function buildSalvageTextFallback(
  completed: CompletedSubagent[],
  incomplete: IncompleteSubagent[]
): DeepResponse {
  const summaryParts: string[] = [];

  if (completed.length > 0) {
    summaryParts.push(`Partial results from ${completed.length} completed analysis${completed.length > 1 ? "es" : ""}.`);
  }
  if (incomplete.length > 0) {
    summaryParts.push(`${incomplete.length} analysis${incomplete.length > 1 ? "es were" : " was"} still in progress: ${incomplete.map(i => i.name).join(", ")}.`);
  }

  const blocks: ResponseBlock[] = [];

  for (const c of completed) {
    blocks.push({
      type: "text" as const,
      content: `**${c.name}**\n\n${truncateToTokenEstimate(c.result, MAX_SUBAGENT_TOKENS)}`,
    });
  }

  if (incomplete.length > 0) {
    blocks.push({
      type: "text" as const,
      content: `**Incomplete Analyses**\n\n${incomplete.map(i => `- ${i.name}: ${i.reason}`).join("\n")}`,
    });
  }

  return {
    summary: summaryParts.join(" ") || "Investigation produced no results.",
    blocks: blocks.length > 0 ? blocks : null,
    confidence: "low",
    followUpQuestions: ["Can you complete the remaining analysis?", "Can you focus on a specific area?"],
  };
}
