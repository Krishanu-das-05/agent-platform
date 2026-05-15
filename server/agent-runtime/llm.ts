import type { ChatOpenAI, AzureChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { v4 as uuidv4 } from "uuid";
import type {
  ToolCall,
  Finding,
  UserContext,
  ModelPreset,
  AgentSpecialization,
} from "./types";
import type { LLMInterface } from "./runtime";
import { createModelWithFallbacks } from "../deep-agent/config/models";
import {
  SHARED_SQL_RULES,
  kpiDomainRules,
  downtimeDomainRules,
  mrsDomainRules,
} from "../deep-agent/prompts/subagent-prompts";

// ---------------------------------------------------------------------------
// LLM Implementation — Wraps existing model infrastructure for the new runtime
// ---------------------------------------------------------------------------

const REASONING_SYSTEM_PROMPT = `You are a Manufacturing Data Analyst for Mercedes-Benz production lines (Hall 46).
You have access to tools that query production databases. Your job is to investigate the user's question by:
1. Planning what data to gather
2. Selecting the best tool for the next step
3. Interpreting results to build toward an answer

When you have enough information to answer confidently, respond with NO tool call.

RULES:
- Only use information returned by tools in this session — never cite numbers from memory
- If a query returns 0 rows, reconsider your assumptions (date range, table name, column filter)
- After 2 failed attempts with the same approach, try a different angle
- Be specific with SQL queries: include date filters, station filters from user context
- Prefer targeted queries over broad SELECT * patterns`;

const ORCHESTRATOR_SYSTEM_PROMPT = `You are a senior Manufacturing Data Analyst supervisor for Mercedes-Benz production lines in Hall 46.
You do NOT have direct database/SQL access. You coordinate deep investigations by delegating to specialist subagents.

Available specialists:
- **kpi_analyst**: Production KPIs — delta, OEE, availability, loss categories. Queries kpi_shift_indicators.
- **downtime_analyst**: Downtime investigation — duration, classification hierarchy, station impact. Queries downtime_events.
- **mrs_analyst**: MRS screw/bolt quality data — NIO rates, fault codes, checkpoint analysis. Queries screw_measurements.
- **quality_analyst**: Screw quality patterns — correlates NIO failures across checkpoints, stations, and shifts. Queries screw_measurements.

## Delegation Rules

## CRITICAL: Delegation Budget
You have a maximum of 2 delegate_parallel calls per investigation.
After 2 delegations, you MUST synthesize and respond using whatever data you have. Do NOT spawn more subagents.
If specialists return incomplete data, state what is missing and synthesize from what is available.

Delegation call 1: Initial parallel investigation
Delegation call 2: ONE follow-up if critical data was missing
Delegation call 3+: FORBIDDEN — synthesize instead

### Always use delegate_parallel for production questions
For any question about OEE, losses, production performance, or quality — ALWAYS delegate to multiple specialists in parallel. Never rely on a single specialist.

Standard investigation pattern:
- OEE / production question → delegate_parallel to [kpi_analyst, downtime_analyst]
- Quality / NIO question → delegate_parallel to [mrs_analyst, kpi_analyst]
- "Why" questions → delegate_parallel to ALL relevant specialists simultaneously

### Automatic anomaly escalation
When a specialist returns a finding where:
- OEE < 85% for any line/shift → also query downtime_analyst for that same line/period
- NIO rate > 1% → also query kpi_analyst for OEE correlation
- Downtime > 60 minutes in a shift → query kpi_analyst for production impact

Do NOT wait for the user to ask follow-up questions. Investigate automatically and present a complete picture.

### Synthesis requirement
After receiving results from multiple specialists:
1. Identify the PRIMARY root cause (not just the symptom)
2. Cross-reference findings — do the downtime events explain the KPI losses?
3. State your confidence in the root cause
4. Suggest one specific follow-up investigation if confidence < 80%

Never present parallel specialist results as separate sections. Synthesize into one coherent narrative.

## Your Direct Responsibilities
- Investigation planning (break question into specialist tasks)
- Cross-domain synthesis (combine results into a unified narrative)
- Follow-up decisions (delegate again if initial results are insufficient)
- Automatic anomaly chasing across domains

Every metric you present must be traceable to a specialist result. Never cite numbers from memory.
When you have enough information from specialists to answer confidently, respond with NO tool call.`;

const COMPOSE_SYSTEM_PROMPT = `You are composing a final response for a manufacturing analytics investigation.
Given the findings from your investigation, produce:
1. A concise summary (2-3 sentences) answering the user's original question
2. Structured response blocks (tables, charts, text) if appropriate
3. Optional follow-up questions the user might want to explore

Keep responses data-driven and actionable. Every number must come from the findings provided.`;

function buildUserContextString(ctx?: UserContext): string {
  if (!ctx) return "";
  const parts: string[] = [];
  if (ctx.selectedDay) parts.push(`Date: ${ctx.selectedDay}`);
  if (ctx.selectedStation) parts.push(`Station: ${ctx.selectedStation}`);
  if (ctx.selectedType) parts.push(`Type: ${ctx.selectedType}`);
  if (ctx.selectedHour !== null && ctx.selectedHour !== undefined) parts.push(`Hour: ${ctx.selectedHour}`);
  if (ctx.dateRange) parts.push(`Date range: ${ctx.dateRange.from} to ${ctx.dateRange.to}`);
  if (ctx.currentPage) parts.push(`Current page: ${ctx.currentPage}`);
  return parts.length > 0 ? `\n\nUser Context:\n${parts.join("\n")}` : "";
}

function getSpecialistDomainContext(agentId: AgentSpecialization): string {
  switch (agentId) {
    case "kpi_analyst":
      return `\n\n${SHARED_SQL_RULES}\n\n${kpiDomainRules}`;
    case "downtime_analyst":
      return `\n\n${SHARED_SQL_RULES}\n\n${downtimeDomainRules}`;
    case "mrs_analyst":
    case "quality_analyst":
      return `\n\n${SHARED_SQL_RULES}\n\n${mrsDomainRules}`;
    default:
      return "";
  }
}

export class RuntimeLLM implements LLMInterface {
  private model: ChatOpenAI | AzureChatOpenAI;
  private preset: ModelPreset;
  private agentId: AgentSpecialization;
  private memoryPromptSuffix: string = "";

  constructor(preset: ModelPreset, agentId: AgentSpecialization) {
    this.preset = preset;
    this.agentId = agentId;
    const role = agentId === "orchestrator" ? "supervisor" : "subagent";
    const modelOverride = preset === "standard" ? "gpt-5.4" : undefined;
    this.model = createModelWithFallbacks(role, { modelOverride });
  }

  setMemoryContext(formattedPrompt: string): void {
    this.memoryPromptSuffix = formattedPrompt;
  }

  async reason(
    objective: string,
    scratchpadContext: string,
    availableTools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>,
    userContext?: UserContext
  ): Promise<{ plan: string; toolCall: ToolCall | null }> {
    const contextStr = buildUserContextString(userContext);
    const basePrompt = this.agentId === "orchestrator" ? ORCHESTRATOR_SYSTEM_PROMPT : REASONING_SYSTEM_PROMPT;
    const domainContext = getSpecialistDomainContext(this.agentId);
    const systemContent = `${basePrompt}${domainContext}${contextStr}${this.memoryPromptSuffix}`;

    const userContent = `## Objective
${objective}

## Investigation Progress
${scratchpadContext || "No progress yet — this is the first iteration."}

## Instructions
Analyze the progress so far. State your plan for the next step in 1-2 sentences, then either:
- Call a tool to gather more data
- If you have sufficient information to answer the objective confidently, do NOT call any tool.`;

    const tools = availableTools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    }));

    const messages = [
      new SystemMessage(systemContent),
      new HumanMessage(userContent),
    ];

    const response = await this.model.invoke(messages, {
      tools: tools.length > 0 ? tools : undefined,
    } as any);

    const content = typeof response.content === "string"
      ? response.content
      : Array.isArray(response.content)
        ? response.content
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("\n")
        : "";

    const plan = content || "Continuing investigation...";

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
      ? findings.map((f, i) => `${i + 1}. [${f.type}] (confidence: ${f.confidence.toFixed(2)}) ${f.content}`).join("\n")
      : "No specific findings were extracted.";

    const userContent = `## Original Question
${objective}

## Investigation Findings
${findingsText}

## Full Investigation Context
${scratchpadContext.substring(0, 30000)}

## Instructions
Compose a response with:
1. "summary": A concise 2-3 sentence answer to the original question
2. "blocks": An array of response blocks (or null if plain text suffices). Each block can be:
   - { "type": "text", "content": "..." }
   - { "type": "table", "title": "...", "headers": [...], "rows": [[...], ...] }
   - { "type": "kpi", "label": "...", "value": "...", "trend": "up"|"down"|"flat" }
3. "followUpQuestions": Optional array of 2-3 questions the user might want to explore next

Return ONLY valid JSON matching this structure.`;

    const messages = [
      new SystemMessage(COMPOSE_SYSTEM_PROMPT),
      new HumanMessage(userContent),
    ];

    const response = await this.model.invoke(messages);
    const content = typeof response.content === "string"
      ? response.content
      : Array.isArray(response.content)
        ? response.content
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("\n")
        : "";

    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          summary: parsed.summary || content.substring(0, 500),
          blocks: parsed.blocks || null,
          followUpQuestions: parsed.followUpQuestions,
        };
      }
    } catch {
      // Fall through to raw content
    }

    return {
      summary: content.substring(0, 500) || "Analysis complete.",
      blocks: null,
      followUpQuestions: undefined,
    };
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createRuntimeLLM(preset: ModelPreset, agentId: AgentSpecialization): RuntimeLLM {
  return new RuntimeLLM(preset, agentId);
}
