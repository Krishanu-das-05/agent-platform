import type { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { v4 as uuidv4 } from "uuid";
import type { ToolCall, Finding, UserContext } from "../../agent-runtime/types";
import type { LLMInterface } from "../../agent-runtime/runtime";
import { createModelWithFallbacks } from "../../deep-agent/config/models";
import type { SpecialistConfig } from "./specialist-config";
import { getSpecialistSystemPrompt } from "./specialist-config";

// ---------------------------------------------------------------------------
// Specialist LLM — Domain-scoped reasoning with schema context
// ---------------------------------------------------------------------------

export class SpecialistLLM implements LLMInterface {
  private model: ChatOpenAI | AzureChatOpenAI;
  private systemPrompt: string;

  constructor(config: SpecialistConfig, schemaContext: string) {
    this.model = createModelWithFallbacks("subagent", { modelOverride: "gpt-5.4" });
    this.systemPrompt = getSpecialistSystemPrompt(config, schemaContext);
  }

  async reason(
    objective: string,
    scratchpadContext: string,
    availableTools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>,
    _userContext?: UserContext
  ): Promise<{ plan: string; toolCall: ToolCall | null }> {
    const userContent = `## Objective
${objective}

## Investigation Progress
${scratchpadContext || "No progress yet — this is the first iteration."}

## Instructions
Analyze progress so far. State your plan for the next step in 1-2 sentences, then either:
- Call a tool to gather more data
- If you have enough information, respond with NO tool call and provide your final analysis.`;

    const tools = availableTools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    }));

    const messages = [
      new SystemMessage(this.systemPrompt),
      new HumanMessage(userContent),
    ];

    const response = await this.model.invoke(messages, {
      tools: tools.length > 0 ? tools : undefined,
    } as any);

    const content = typeof response.content === "string"
      ? response.content
      : Array.isArray(response.content)
        ? response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n")
        : "";

    const plan = content || "Continuing analysis...";

    const toolCalls = (response as any).tool_calls;
    if (toolCalls && toolCalls.length > 0) {
      const tc = toolCalls[0];
      return {
        plan,
        toolCall: {
          id: tc.id || uuidv4(),
          name: tc.name,
          input: tc.args || {},
        },
      };
    }

    return { plan, toolCall: null };
  }

  async composeResponse(
    objective: string,
    findings: Finding[],
    scratchpadContext: string
  ): Promise<{ summary: string; blocks: unknown[] | null; followUpQuestions?: string[] }> {
    const findingsText = findings.length > 0
      ? findings.map((f, i) => `${i + 1}. [${f.type}] (conf: ${f.confidence.toFixed(2)}) ${f.content}`).join("\n")
      : "No specific findings extracted.";

    const userContent = `## Original Objective
${objective}

## Findings
${findingsText}

## Context
${scratchpadContext.substring(0, 4000)}

Provide a concise summary (2-4 sentences) of what you found. Focus on key numbers and actionable insights.`;

    const messages = [
      new SystemMessage(this.systemPrompt),
      new HumanMessage(userContent),
    ];

    const response = await this.model.invoke(messages);
    const content = typeof response.content === "string"
      ? response.content
      : Array.isArray(response.content)
        ? response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n")
        : "";

    return {
      summary: content.substring(0, 1500) || "Analysis complete.",
      blocks: null,
    };
  }
}
