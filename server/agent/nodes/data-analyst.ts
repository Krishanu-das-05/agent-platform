import { SystemMessage, HumanMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { dispatchCustomEvent } from "@langchain/core/callbacks/dispatch";
import { AgentState } from "../state";
import type { FaultCodeLookup } from "../state";
import { AGENT_CONFIG, getModelPreset } from "../config";
import { executeSqlTool } from "../tools/execute-sql";
import { lookupFaultCodeTool } from "../tools/lookup-fault-code";
import { ANALYST_SYSTEM_PROMPT } from "../prompts/analyst-system";
import { createModel } from "../openai";

function detectSqlDomain(sql: string): string {
  const lower = sql.toLowerCase();
  const tables: string[] = [];
  if (lower.includes("screw_measurements")) tables.push("screw");
  if (lower.includes("downtime_events")) tables.push("downtime");
  if (lower.includes("kpi_shift_indicators")) tables.push("kpi");
  if (tables.length >= 2) return "Cross-domain agent";
  if (tables.includes("screw")) return "Screwing agent";
  if (tables.includes("downtime")) return "Downtime agent";
  if (tables.includes("kpi")) return "KPI agent";
  return "Data agent";
}

function extractFaultCodesFromResult(parsed: { columns?: string[]; rows?: Record<string, unknown>[] }): string[] {
  if (!parsed.columns || !parsed.rows || parsed.rows.length === 0) return [];
  const faultColumns = parsed.columns.filter(col => {
    const lower = col.toLowerCase();
    return lower === "fault_code" || lower === "error_code" ||
      lower.includes("fault_code") || lower.includes("error_code");
  });
  if (faultColumns.length === 0) return [];
  const codes = new Set<string>();
  for (const row of parsed.rows) {
    for (const col of faultColumns) {
      const val = row[col];
      if (val && typeof val === "string" && val.trim().length > 0) {
        codes.add(val.trim());
      }
    }
  }
  return Array.from(codes);
}

function formatFaultCodeProgress(codes: string[]): string {
  if (codes.length <= 5) {
    return `Looking up fault codes: ${codes.join(", ")}`;
  }
  return `Looking up fault codes: ${codes.slice(0, 5).join(", ")} +${codes.length - 5} more`;
}

function extractFaultCodeMentions(text: string): string[] {
  const codePattern = /\b([A-Z]\d{1,3}[A-Za-z]?)\b/g;
  const explicitPattern = /(?:fault|error)\s*code\s+["']?([A-Z0-9]+)["']?/gi;
  const codes = new Set<string>();

  let match;
  while ((match = codePattern.exec(text)) !== null) {
    const code = match[1];
    if (/^\d+$/.test(code)) continue;
    const num = parseInt(code.slice(1), 10);
    if (num >= 320 && num <= 339) continue;
    if (/^[A-Z]\d{1,3}[A-Za-z]?$/.test(code)) {
      codes.add(code);
    }
  }

  while ((match = explicitPattern.exec(text)) !== null) {
    codes.add(match[1].toUpperCase());
  }

  return Array.from(codes);
}

function parseLookupResult(resultStr: string): FaultCodeLookup[] {
  try {
    const parsed = JSON.parse(resultStr);
    const lookups: FaultCodeLookup[] = [];
    for (const [code, data] of Object.entries(parsed)) {
      const entry = data as Record<string, unknown>;
      if (entry.error_text && entry.error_text !== "NOT_FOUND") {
        lookups.push({
          code,
          error_text: String(entry.error_text),
          full_error: String(entry.full_error || ""),
        });
      }
    }
    return lookups;
  } catch {
    return [];
  }
}

function buildFaultCodeSystemMessage(lookups: FaultCodeLookup[]): SystemMessage {
  const lines = lookups.map(l =>
    `${l.code} → error_text: "${l.error_text}"${l.full_error ? `, full_error: "${l.full_error}"` : ""}`
  );
  return new SystemMessage(
    `AUTHORITATIVE FAULT CODE DEFINITIONS (auto-retrieved from engineering database):\n` +
    lines.join("\n") + "\n" +
    `You MUST use these exact error_text values verbatim in your findings. Do NOT substitute, translate, or paraphrase them.`
  );
}

export async function dataAnalyst(state: typeof AgentState.State) {
  await dispatchCustomEvent("agent_progress", {
    step: "data_analyst",
    message: "Analyzing your question...",
  });

  const preset = getModelPreset(state.modelPreset);
  const model = createModel({ modelName: preset.analyst }).bindTools([executeSqlTool, lookupFaultCodeTool]);

  const internalMessages: Array<SystemMessage | HumanMessage | AIMessage | ToolMessage> = [
    new SystemMessage(ANALYST_SYSTEM_PROMPT),
  ];

  if (state.schemaContext) {
    internalMessages.push(new SystemMessage(`DATABASE SCHEMA:\n${state.schemaContext}`));
  }

  if (state.userContext) {
    const ctx = state.userContext;
    let contextStr = "USER'S CURRENT CONTEXT (filters applied in the UI):";
    if (ctx.selectedDay) contextStr += `\n- Selected day: ${ctx.selectedDay}`;
    if (ctx.selectedStation) contextStr += `\n- Selected station: ${ctx.selectedStation}`;
    if (ctx.selectedType) contextStr += `\n- Selected downtime type: ${ctx.selectedType}`;
    if (ctx.selectedHour !== null && ctx.selectedHour !== undefined) contextStr += `\n- Selected hour: ${ctx.selectedHour}`;
    if (ctx.dateRange) contextStr += `\n- Date range: ${ctx.dateRange.from} to ${ctx.dateRange.to}`;
    internalMessages.push(new SystemMessage(contextStr));
  }

  if (state.currentPage) {
    const pageGuidance: Record<string, string> = {
      calendar: "User is viewing the calendar heatmap. Focus on daily-level analysis — compare day-to-day production and downtime totals.",
      stations: "User is viewing the station grid. Focus on station-level analysis — break down by individual stations and zones.",
      insights: "User is viewing the insights/pareto page. Focus on category breakdowns — downtime types, classifications, and rankings.",
      compare: "User is viewing period comparison. Focus on comparative analysis — contrasting two time periods or shifts.",
    };
    const guidance = pageGuidance[state.currentPage] || "";
    if (guidance) {
      internalMessages.push(new SystemMessage(`PAGE CONTEXT:\n${guidance}`));
    }
  }

  const question = state.dataRequest || "Analyze the production data";
  internalMessages.push(new HumanMessage(question));

  const mentionedCodes = extractFaultCodeMentions(question);
  const intentKeywords = /what\s+(does|is|are|do)|meaning|explain|describe|definition/i;
  if (mentionedCodes.length > 0 && intentKeywords.test(question)) {
    internalMessages.push(new SystemMessage(
      `CRITICAL: The user is asking about specific fault codes: ${mentionedCodes.join(", ")}.\n` +
      `You MUST call lookup_fault_code with these codes IMMEDIATELY as your FIRST action.\n` +
      `Do NOT answer from memory. The lookup tool is the ONLY authoritative source.`
    ));
  }

  const sqlQueries: Array<{ sql: string; rowCount: number; summary: string }> = [];
  const analystDataSets: Array<{ query: string; columns: string[]; rows: Record<string, unknown>[]; summary: string }> = [];
  const accumulatedLookups: FaultCodeLookup[] = [];
  let queryIndex = 0;

  for (let i = 0; i < AGENT_CONFIG.maxAnalystIterations; i++) {
    const response = await model.invoke(internalMessages);
    internalMessages.push(response);

    if (response.tool_calls && response.tool_calls.length > 0) {
      const pendingToolMessages: ToolMessage[] = [];
      const pendingRetryHints: SystemMessage[] = [];

      for (const toolCall of response.tool_calls) {
        const callId = toolCall.id || `call_${i}_${Date.now()}`;
        try {
          if (toolCall.name === "execute_sql") {
            const sqlQuery = toolCall.args?.query || "";
            const domain = detectSqlDomain(sqlQuery);
            const queryStep = `data_analyst_query_${queryIndex}`;
            queryIndex++;

            await dispatchCustomEvent("agent_progress", {
              step: queryStep,
              message: `${domain} is querying...`,
            });

            const result = await executeSqlTool.invoke({ query: sqlQuery });

            let parsedResult: { columns?: string[]; rows?: Record<string, unknown>[]; rowCount?: number; error?: string } = {};
            try {
              parsedResult = JSON.parse(result);
              sqlQueries.push({
                sql: sqlQuery,
                rowCount: parsedResult.rowCount || 0,
                summary: parsedResult.error || `${parsedResult.rowCount} rows returned`,
              });

              if (!parsedResult.error && parsedResult.rows) {
                analystDataSets.push({
                  query: sqlQuery,
                  columns: parsedResult.columns || [],
                  rows: parsedResult.rows,
                  summary: `${parsedResult.rowCount} rows returned`,
                });
              }

              await dispatchCustomEvent("agent_progress", {
                step: queryStep,
                message: (parsedResult.error || !parsedResult.rowCount)
                  ? `${domain} is analyzing...`
                  : `${domain} found ${parsedResult.rowCount} rows`,
              });
            } catch {
              sqlQueries.push({ sql: sqlQuery, rowCount: 0, summary: "Parse error" });
            }

            pendingToolMessages.push(
              new ToolMessage({
                content: result,
                tool_call_id: callId,
              })
            );

            try {
              if ((parsedResult.rowCount === 0 || parsedResult.error) && i < AGENT_CONFIG.maxAnalystIterations - 1) {
                const retryHint = parsedResult.error
                  ? `SYSTEM: Your query failed with error: "${parsedResult.error}". Fix the SQL error and retry. Common fixes: check column names against the schema, ensure correct casts (CAST(actual AS NUMERIC)), use correct shift column (kpi: shift, downtime: shift_number), use text comparisons for station ('325' not 325).`
                  : `SYSTEM: Your query returned 0 rows. This likely means your query has an issue. DO NOT give up. Try a SIMPLER query without CTEs — for example: SELECT production_day, downtime_type, classification_2, production_station, downtime_duration FROM downtime_events WHERE band_to_display='FW4' AND shift_number!=0 AND production_day = '...' ORDER BY downtime_duration DESC LIMIT 20. If the simple query also returns 0 rows, the data genuinely does not exist for that date/line. Check band_to_display values in the schema context.`;
                pendingRetryHints.push(new SystemMessage(retryHint));
              }
            } catch (e) {
              console.warn("Failed to parse SQL tool result:", e);
            }

            if (!parsedResult.error && parsedResult.rows && parsedResult.rows.length > 0) {
              const faultCodes = extractFaultCodesFromResult(parsedResult as { columns?: string[]; rows?: Record<string, unknown>[] });
              if (faultCodes.length > 0) {
                const alreadyLookedUp = new Set(accumulatedLookups.map(l => l.code));
                const newCodes = faultCodes.filter(c => !alreadyLookedUp.has(c));
                if (newCodes.length > 0) {
                  await dispatchCustomEvent("agent_progress", {
                    step: "data_analyst",
                    message: formatFaultCodeProgress(newCodes),
                  });
                  try {
                    const lookupResult = await lookupFaultCodeTool.invoke({ codes: newCodes });
                    const lookups = parseLookupResult(lookupResult);
                    if (lookups.length > 0) {
                      accumulatedLookups.push(...lookups);
                      pendingRetryHints.push(buildFaultCodeSystemMessage(lookups));
                    }
                  } catch (lookupErr) {
                    console.warn("Auto fault code lookup failed, LLM can still call manually:", lookupErr);
                  }
                }
              }
            }

          } else if (toolCall.name === "lookup_fault_code") {
            const codes: string[] = toolCall.args?.codes || [];
            await dispatchCustomEvent("agent_progress", {
              step: "data_analyst",
              message: codes.length > 0 ? formatFaultCodeProgress(codes) : "Looking up fault code definitions...",
            });
            const result = await lookupFaultCodeTool.invoke(toolCall.args);
            pendingToolMessages.push(
              new ToolMessage({
                content: result,
                tool_call_id: callId,
              })
            );

            const lookups = parseLookupResult(result);
            if (lookups.length > 0) {
              accumulatedLookups.push(...lookups);
            }

            pendingRetryHints.push(new SystemMessage(
              "SYSTEM: The fault code lookup above contains AUTHORITATIVE definitions from the engineering CSV. " +
              "You MUST include these exact error_text values verbatim in your findings. " +
              "Do NOT substitute, translate, or paraphrase them. For example, if the tool says P90 = \"Gruppen NIO\", write \"Gruppen NIO\" — not \"Position not OK\" or \"general process error\"."
            ));
          } else {
            pendingToolMessages.push(
              new ToolMessage({
                content: JSON.stringify({ error: `Unknown tool '${toolCall.name}'. Available tools: execute_sql, lookup_fault_code.` }),
                tool_call_id: callId,
              })
            );
          }
        } catch (toolErr: unknown) {
          pendingToolMessages.push(
            new ToolMessage({
              content: JSON.stringify({ error: `Tool execution failed: ${toolErr instanceof Error ? toolErr.message : "Unknown error"}`, rows: [], rowCount: 0 }),
              tool_call_id: callId,
            })
          );
        }
      }

      internalMessages.push(...pendingToolMessages);
      if (pendingRetryHints.length > 0) {
        internalMessages.push(...pendingRetryHints);
      }
    } else {
      break;
    }
  }

  const lastAiMessage = internalMessages
    .filter((m): m is AIMessage => m instanceof AIMessage)
    .pop();

  const findings = typeof lastAiMessage?.content === "string"
    ? lastAiMessage.content
    : "Analysis completed but no summary was generated.";

  await dispatchCustomEvent("agent_progress", {
    step: "data_analyst",
    message: "Analysis complete",
  });

  const deduped = new Map(accumulatedLookups.map(l => [l.code, l]));

  return {
    sqlQueries,
    analystFindings: findings,
    analystDataSets,
    dataRequest: null,
    faultCodeLookups: Array.from(deduped.values()),
  };
}
