import { BaseMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { storage } from "../postgres-storage";
import { MODELS } from "./config";
import { createModel } from "./openai";
import type { ResponseBlock } from "@shared/schema";

export function getMessageTypeStr(msg: BaseMessage): string {
  if ('_getType' in msg && typeof msg._getType === 'function') {
    return msg._getType();
  }
  return msg.constructor?.name?.toLowerCase() || '';
}

export interface GraphState {
  values?: {
    messages?: BaseMessage[];
    responseBlocks?: ResponseBlock[] | null;
  };
}

export async function generateThreadTitleAsync(threadId: string, userMessage: string, userId?: string) {
  const currentTitle = await storage.getThreadTitle(threadId);
  if (currentTitle && currentTitle !== "New conversation") return;

  try {
    const model = createModel({ modelName: MODELS.summarize, maxTokens: 30 });

    const response = await model.invoke([
      new SystemMessage(
        "Generate a very short title (3-6 words) for this manufacturing data analysis conversation. " +
        "No quotes, no punctuation at the end. Examples: 'Downtime analysis Monday', 'Station 325 performance', 'Weekly OEE comparison'"
      ),
      new HumanMessage(userMessage),
    ]);

    const title = typeof response.content === "string"
      ? response.content.trim().replace(/^["']|["']$/g, "").substring(0, 100)
      : "New conversation";

    await storage.updateThreadTitle(threadId, title, userId);
  } catch (error) {
    console.error("Async title generation error:", error);
  }
}
