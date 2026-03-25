import { BaseMessage, AIMessage, ToolMessage } from "@langchain/core/messages";

function getMessageType(msg: BaseMessage): string {
  if (typeof msg._getType === "function") {
    return msg._getType();
  }
  if (msg.constructor?.name === "AIMessage" || msg.constructor?.name === "AIMessageChunk") return "ai";
  if (msg.constructor?.name === "ToolMessage") return "tool";
  if (msg.constructor?.name === "HumanMessage") return "human";
  if (msg.constructor?.name === "SystemMessage") return "system";
  const raw = msg as unknown as Record<string, unknown>;
  const kwargs = raw.kwargs as Record<string, unknown> | undefined;
  const lcKwargs = raw.lc_kwargs as Record<string, unknown> | undefined;
  const role = (raw.role as string) || (kwargs?.role as string) || (lcKwargs?.role as string) || "";
  if (role === "assistant" || role === "ai") return "ai";
  if (role === "tool") return "tool";
  if (role === "user" || role === "human") return "human";
  if (role === "system") return "system";
  if (raw.tool_call_id || kwargs?.tool_call_id || lcKwargs?.tool_call_id) return "tool";
  const toolCalls = raw.tool_calls as unknown[] | undefined;
  const additionalToolCalls = (msg.additional_kwargs?.tool_calls) as unknown[] | undefined;
  const kwargsToolCalls = kwargs?.tool_calls as unknown[] | undefined;
  if ((toolCalls && toolCalls.length > 0) || (additionalToolCalls && additionalToolCalls.length > 0) ||
      (kwargsToolCalls && kwargsToolCalls.length > 0)) return "ai";
  return "";
}

function hasAnyToolCalls(msg: BaseMessage): boolean {
  const raw = msg as unknown as Record<string, unknown>;
  const kwargs = raw.kwargs as Record<string, unknown> | undefined;
  const lcKwargs = raw.lc_kwargs as Record<string, unknown> | undefined;
  const toolCalls = raw.tool_calls as unknown[] | undefined;
  if (toolCalls && Array.isArray(toolCalls) && toolCalls.length > 0) return true;
  const additionalToolCalls = msg.additional_kwargs?.tool_calls as unknown[] | undefined;
  if (additionalToolCalls && Array.isArray(additionalToolCalls) && additionalToolCalls.length > 0) return true;
  const kwargsToolCalls = kwargs?.tool_calls as unknown[] | undefined;
  if (kwargsToolCalls && Array.isArray(kwargsToolCalls) && kwargsToolCalls.length > 0) return true;
  const lcKwargsToolCalls = lcKwargs?.tool_calls as unknown[] | undefined;
  if (lcKwargsToolCalls && Array.isArray(lcKwargsToolCalls) && lcKwargsToolCalls.length > 0) return true;
  const kwargsAdditional = kwargs?.additional_kwargs as Record<string, unknown> | undefined;
  const kwargsAdditionalToolCalls = kwargsAdditional?.tool_calls as unknown[] | undefined;
  if (kwargsAdditionalToolCalls && kwargsAdditionalToolCalls.length > 0) return true;
  return false;
}

export function sanitizeMessages(messages: BaseMessage[]): BaseMessage[] {
  const result: BaseMessage[] = [];

  for (const msg of messages) {
    const type = getMessageType(msg);

    if (type === "tool") {
      continue;
    }

    if (type === "ai" && hasAnyToolCalls(msg)) {
      const textContent = typeof msg.content === "string" && msg.content.length > 0
        ? msg.content
        : "I analyzed the data.";

      const cleanKwargs = { ...(msg.additional_kwargs || {}) };
      delete cleanKwargs.tool_calls;

      const responseBlocks = cleanKwargs.response_blocks;

      result.push(
        new AIMessage({
          content: textContent,
          additional_kwargs: responseBlocks ? { response_blocks: responseBlocks } : {},
        })
      );
      continue;
    }

    result.push(msg);
  }

  return result;
}
