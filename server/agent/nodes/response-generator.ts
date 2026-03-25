import { BaseMessage, SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";
import { dispatchCustomEvent } from "@langchain/core/callbacks/dispatch";
import { AgentState } from "../state";
import type { FaultCodeLookup } from "../state";
import { ROUTER_ACTIONS, getModelPreset } from "../config";
import { sanitizeMessages } from "../utils";
import { createModel } from "../openai";
import type { ResponseBlock, ChartDataPoint } from "@shared/schema";
import { RESPONSE_SYSTEM_PROMPT, structuredResponseSchema } from "../prompts/response-generator";

const MAX_BAR_CHART_ITEMS = 10;
const MAX_LINE_CHART_POINTS = 30;
const MAX_COMPARISON_ROWS = 10;
const MAX_WATERFALL_SEGMENTS = 9;

function enforceChartLimits(blocks: ResponseBlock[]): ResponseBlock[] {
  return blocks.map((block) => {
    if (block.type === "bar_chart") {
      let data = block.data;
      if (data.length > MAX_BAR_CHART_ITEMS) {
        const top = data.slice(0, MAX_BAR_CHART_ITEMS - 1);
        const rest = data.slice(MAX_BAR_CHART_ITEMS - 1);
        const othersValue = rest.reduce((sum, d) => sum + d.value, 0);
        const othersEntry: ChartDataPoint = { name: "Others", value: Math.round(othersValue * 10) / 10, color: null };
        data = [...top, othersEntry];
      }
      if (data.length === 1) {
        return {
          type: "metric_cards" as const,
          metrics: [{
            label: block.title,
            value: `${data[0].value} ${block.unit}`,
            delta: null,
            sentiment: null,
          }],
        };
      }
      return { ...block, data };
    }

    if (block.type === "line_chart") {
      const series = block.series.slice(0, 5).map((s) => ({
        ...s,
        data: s.data.length > MAX_LINE_CHART_POINTS
          ? s.data.slice(s.data.length - MAX_LINE_CHART_POINTS)
          : s.data,
      }));
      return { ...block, series };
    }

    if (block.type === "comparison_table") {
      return {
        ...block,
        rows: block.rows.slice(0, MAX_COMPARISON_ROWS),
      };
    }

    if (block.type === "waterfall") {
      let data = block.data;
      if (data.length > MAX_WATERFALL_SEGMENTS) {
        const totalEntry = data.find((d) => d.isTotal);
        const nonTotal = data.filter((d) => !d.isTotal);
        const top = nonTotal.slice(0, MAX_WATERFALL_SEGMENTS - 2);
        const rest = nonTotal.slice(MAX_WATERFALL_SEGMENTS - 2);
        const othersValue = rest.reduce((sum, d) => sum + d.value, 0);
        data = [...top, { name: "Other", value: Math.round(othersValue * 10) / 10, isTotal: false }];
        if (totalEntry) data.push(totalEntry);
      }
      return { ...block, data };
    }

    return block;
  });
}

function buildFaultCodeReferenceMessage(lookups: FaultCodeLookup[]): SystemMessage {
  const lines = lookups.map(l =>
    `${l.code} → "${l.error_text}"${l.full_error ? ` (Full: "${l.full_error}")` : ""}`
  );
  return new SystemMessage(
    `AUTHORITATIVE FAULT CODE REFERENCE (from engineering database — use these EXACT texts):\n` +
    lines.join("\n") + "\n" +
    `When mentioning any of these fault codes, you MUST use the exact error_text shown above.`
  );
}

export async function responseGenerator(state: typeof AgentState.State) {
  await dispatchCustomEvent("agent_progress", {
    step: "response_generator",
    message: "Formatting response...",
  });

  const preset = getModelPreset(state.modelPreset);
  const model = createModel({ modelName: preset.responseGen });

  const structuredModel = model.withStructuredOutput(structuredResponseSchema, {
    name: "structured_response",
  });

  const messages: BaseMessage[] = [new SystemMessage(RESPONSE_SYSTEM_PROMPT)];

  if (state.faultCodeLookups && state.faultCodeLookups.length > 0) {
    messages.push(buildFaultCodeReferenceMessage(state.faultCodeLookups));
  }

  const cleanMessages = sanitizeMessages(state.messages);

  if (state.routerAction === ROUTER_ACTIONS.RESPOND_DIRECTLY) {
    messages.push(...cleanMessages);
    messages.push(new SystemMessage("Respond directly to the user's message. Be helpful and concise. Use only text blocks for simple questions."));
  } else {
    messages.push(...cleanMessages);

    let analysisContext = "\n\n--- ANALYSIS RESULTS ---\n";

    if (state.analystFindings) {
      analysisContext += `\nDATA FINDINGS:\n${state.analystFindings}\n`;
    }

    if (state.sqlQueries?.length > 0) {
      analysisContext += `\nQUERIES EXECUTED: ${state.sqlQueries.length}\n`;
    }

    if (state.analystDataSets?.length > 0) {
      analysisContext += `\nRAW DATA AVAILABLE FOR CHARTS:\n`;
      for (const ds of state.analystDataSets) {
        const preview = ds.rows.slice(0, 20);
        analysisContext += `Query: ${ds.query}\nColumns: ${ds.columns.join(", ")}\nRows (${ds.rows.length} total, showing first ${preview.length}):\n${JSON.stringify(preview, null, 1)}\n\n`;
      }
    }

    messages.push(new SystemMessage(analysisContext));
    messages.push(new SystemMessage(
      "Analyze the data findings and format into structured blocks. " +
      "Follow the RESPONSE STRUCTURE, CHART TYPE SELECTION, SMART AGGREGATION, and UNIT FORMATTING rules strictly. " +
      "Frame findings relative to baselines when available (e.g., '2.3x the 7-day average'). " +
      "Use the raw data to populate charts — show top 5-7 items, not all. " +
      "Include key numbers as metric cards with delta and sentiment. " +
      "ALWAYS end with action_buttons suggesting next investigation steps."
    ));
  }

  let blocks: ResponseBlock[];

  try {
    const result = await structuredModel.invoke(messages);
    blocks = result.blocks as ResponseBlock[];
    if (!blocks || blocks.length === 0) {
      throw new Error("Empty blocks array from structured output");
    }
  } catch (err: unknown) {
    console.error("Structured output failed, falling back to text:", err instanceof Error ? err.message : String(err));
    const fallbackModel = createModel({ modelName: preset.responseGen });
    const fallbackMessages: BaseMessage[] = [
      new SystemMessage(
        "You are a manufacturing operations assistant for FactoryMind. " +
        "Provide a clear, helpful response in plain text (markdown is OK). " +
        "Be concise and data-driven. Do NOT return JSON."
      ),
    ];
    if (state.faultCodeLookups && state.faultCodeLookups.length > 0) {
      fallbackMessages.push(buildFaultCodeReferenceMessage(state.faultCodeLookups));
    }
    fallbackMessages.push(...cleanMessages);
    if (state.analystFindings) {
      fallbackMessages.push(new SystemMessage(`Analysis findings:\n${state.analystFindings}`));
    }
    const fallbackResponse = await fallbackModel.invoke(fallbackMessages);
    const fallbackContent = typeof fallbackResponse.content === "string" ? fallbackResponse.content : "I've completed the analysis.";
    blocks = [{ type: "text", content: fallbackContent }];
  }

  blocks = enforceChartLimits(blocks);

  const textFallback = blocks
    .filter((b): b is { type: "text"; content: string } => b.type === "text")
    .map(b => b.content)
    .join("\n\n");

  return {
    messages: [new AIMessage({
      content: textFallback || "Analysis complete.",
      additional_kwargs: { response_blocks: blocks },
    })],
    responseBlocks: blocks,
  };
}
