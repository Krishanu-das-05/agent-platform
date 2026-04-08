import {
  createMiddleware,
  toolRetryMiddleware,
  ToolMessage,
} from "langchain";
import { query as dbQuery } from "../../db/connection";
import { getSchemaContext, buildSkillDirectoryListing } from "../context/schema-context";
import { SYSTEM_SKILLS } from "../skills/seed-data";
import { DEEP_AGENT_SEMANTIC_DICTIONARY } from "../context/semantic-dictionary";

let cachedUserSkillMeta: Array<{ name: string; description: string }> = [];

const FORBIDDEN_PATTERNS = [
  /\b(CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i,
  /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT)\b/i,
  /\b(GRANT|REVOKE|VACUUM|ANALYZE|REINDEX|CLUSTER)\b/i,
  /\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i,
  /\b(COPY|EXECUTE|PREPARE|DEALLOCATE|LOAD|pg_)\b/i,
  /\b(pg_sleep|pg_terminate|pg_cancel|lo_import|lo_export)\b/i,
];

const SQL_TOOL_NAMES = [
  "execute_kpi_sql",
  "execute_downtime_sql",
  "execute_screw_sql",
];

const TOOL_ALLOWED_TABLES: Record<string, string[]> = {
  execute_kpi_sql: ["kpi_shift_indicators"],
  execute_downtime_sql: ["downtime_events"],
  execute_screw_sql: ["screw_measurements"],
};

const ALL_DOMAIN_TABLES = ["kpi_shift_indicators", "downtime_events", "screw_measurements"];

const MAX_LIMIT = 500;

function validateSql(sql: string): { valid: boolean; error?: string } {
  const trimmed = sql.trim();

  if (!/^\s*(SELECT|WITH)\b/i.test(trimmed)) {
    return { valid: false, error: "Only SELECT queries are allowed. Query must start with SELECT or WITH." };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { valid: false, error: `Forbidden SQL pattern detected: ${pattern.source}` };
    }
  }

  return { valid: true };
}

const TOOL_FORBIDDEN_COLUMNS: Record<string, Array<{ col: string; table: string }>> = {
  execute_screw_sql: [
    { col: "downtime_duration", table: "downtime_events" },
    { col: "downtime_type", table: "downtime_events" },
    { col: "classification_1", table: "downtime_events" },
    { col: "classification_2", table: "downtime_events" },
    { col: "classification_3", table: "downtime_events" },
    { col: "classification_4", table: "downtime_events" },
    { col: "gae_waterfall", table: "downtime_events" },
    { col: "production_station", table: "downtime_events/kpi_shift_indicators" },
    { col: "losses_technic", table: "kpi_shift_indicators" },
    { col: "losses_organization", table: "kpi_shift_indicators" },
    { col: "losses_total", table: "kpi_shift_indicators" },
    { col: "oee", table: "kpi_shift_indicators" },
  ],
  execute_downtime_sql: [
    { col: "fault_code", table: "screw_measurements" },
    { col: "conclusion", table: "screw_measurements" },
    { col: "code_system", table: "screw_measurements" },
    { col: "torque_value", table: "screw_measurements" },
    { col: "angle_value", table: "screw_measurements" },
    { col: "measurement_date", table: "screw_measurements" },
  ],
  execute_kpi_sql: [
    { col: "fault_code", table: "screw_measurements" },
    { col: "conclusion", table: "screw_measurements" },
    { col: "downtime_duration", table: "downtime_events" },
    { col: "downtime_type", table: "downtime_events" },
  ],
};

function validateTableAccess(sql: string, toolName: string): { valid: boolean; error?: string } {
  const allowed = TOOL_ALLOWED_TABLES[toolName];
  if (!allowed) return { valid: true };

  const referencedForbidden: string[] = [];
  for (const table of ALL_DOMAIN_TABLES) {
    if (!allowed.includes(table) && sqlContainsIdentifier(sql, table)) {
      referencedForbidden.push(table);
    }
  }

  if (referencedForbidden.length > 0) {
    return {
      valid: false,
      error: `Domain violation: ${toolName} can only query ${allowed.join(", ")}. ` +
        `Remove references to: ${referencedForbidden.join(", ")}. ` +
        `Use the correct tool for those tables.`,
    };
  }

  const forbidden = TOOL_FORBIDDEN_COLUMNS[toolName];
  if (forbidden) {
    for (const { col, table } of forbidden) {
      if (sqlContainsIdentifier(sql, col)) {
        return {
          valid: false,
          error: `Domain violation: column "${col}" belongs to ${table}, not ${allowed.join(", ")}. ` +
            `Use the correct tool for that table.`,
        };
      }
    }
  }

  return { valid: true };
}

function hasLimit(sql: string): boolean {
  return /\bLIMIT\s+\d+/i.test(sql);
}

function appendLimit(sql: string): string {
  const trimmed = sql.trim().replace(/;$/, "");
  return `${trimmed} LIMIT ${MAX_LIMIT}`;
}

function sqlContainsIdentifier(sql: string, identifier: string): boolean {
  const pattern = new RegExp(`\\b${identifier}\\b`, "i");
  return pattern.test(sql);
}

function hasWhereClause(sql: string): boolean {
  return /\bWHERE\b/i.test(sql);
}

export const sqlGuardrailMiddleware = createMiddleware({
  name: "sqlGuardrail",
  wrapToolCall: async (request, handler) => {
    if (!SQL_TOOL_NAMES.includes(request.toolCall.name)) {
      return handler(request);
    }

    const toolCallId = request.toolCall.id ?? "unknown";

    const query = request.toolCall.args?.query as string;
    if (!query) {
      return new ToolMessage({
        content: "Error: No SQL query provided.",
        tool_call_id: toolCallId,
        status: "error",
      });
    }

    const validation = validateSql(query);
    if (!validation.valid) {
      return new ToolMessage({
        content: `SQL guardrail blocked: ${validation.error}`,
        tool_call_id: toolCallId,
        status: "error",
      });
    }

    const tableAccess = validateTableAccess(query, request.toolCall.name);
    if (!tableAccess.valid) {
      console.warn(`[sql-guardrail] Domain violation blocked: tool=${request.toolCall.name} query=${query.substring(0, 120)}`);
      return new ToolMessage({
        content: `SQL guardrail blocked: ${tableAccess.error}`,
        tool_call_id: toolCallId,
        status: "error",
      });
    }

    if (sqlContainsIdentifier(query, "screw_measurements") && !hasWhereClause(query)) {
      return new ToolMessage({
        content:
          "SQL guardrail blocked: Queries on screw_measurements MUST include a WHERE clause to avoid scanning all rows. " +
          "Add a filter on measurement_date, stations, conclusion, or shift.",
        tool_call_id: toolCallId,
        status: "error",
      });
    }

    let finalQuery = query;
    if (!hasLimit(query)) {
      finalQuery = appendLimit(query);
    }

    if (finalQuery !== query) {
      request.toolCall.args = { ...request.toolCall.args, query: finalQuery };
    }

    return handler(request);
  },
});

export const userContextMiddleware = createMiddleware({
  name: "userContext",
  wrapModelCall: async (request, handler) => {
    const runtime = (request as unknown as Record<string, unknown>).runtime as Record<string, unknown> | undefined;
    const ctx = runtime?.context as Record<string, unknown> | undefined;
    if (!ctx) {
      return handler(request);
    }

    const lines: string[] = [];
    if (ctx.selectedDay) lines.push(`- Selected Day: ${ctx.selectedDay}`);
    if (ctx.selectedStation) lines.push(`- Selected Station: ${ctx.selectedStation}`);
    if (ctx.selectedType) lines.push(`- Downtime Type Filter: ${ctx.selectedType}`);
    if (ctx.selectedHour !== undefined && ctx.selectedHour !== null) lines.push(`- Selected Hour: ${ctx.selectedHour}`);
    if (ctx.currentPage) lines.push(`- Current Page: ${ctx.currentPage}`);
    if (ctx.language) lines.push(`- Language: ${ctx.language}`);

    if (lines.length > 0) {
      const contextBlock = "\n\n## Current User Context\n" + lines.join("\n");
      const currentPrompt = request.systemPrompt ?? "";
      console.log(`[deep-agent] userContext appended ${contextBlock.length} chars`);
      return handler({ ...request, systemPrompt: currentPrompt + contextBlock });
    }

    return handler(request);
  },
});

export const schemaContextMiddleware = createMiddleware({
  name: "schemaContext",
  wrapModelCall: async (request, handler) => {
    const schemaBlock = await getSchemaContext();

    const runtime = (request as unknown as Record<string, unknown>).runtime as Record<string, unknown> | undefined;
    const ctx = runtime?.context as Record<string, unknown> | undefined;
    const perRequestSkillMeta = ctx?._userSkillMeta as Array<{ name: string; description: string }> | undefined;

    const skillsListing = buildSkillDirectoryListing(perRequestSkillMeta || cachedUserSkillMeta);
    const contextBlock = "\n\n" + schemaBlock + "\n\n" + DEEP_AGENT_SEMANTIC_DICTIONARY + "\n\n" + skillsListing;
    const currentPrompt = request.systemPrompt ?? "";
    return handler({ ...request, systemPrompt: currentPrompt + contextBlock });
  },
});

export function loadSystemSkillFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const skill of SYSTEM_SKILLS) {
    const safeDesc = JSON.stringify(skill.description);
    files[`/skills/${skill.name}/SKILL.md`] =
      `---\nname: ${skill.name}\ndescription: ${safeDesc}\ndomain: ${skill.domain}\n---\n\n${skill.content}`;
  }
  return files;
}

export async function loadSkillFiles(
  userId?: string
): Promise<{ files: Record<string, string>; userSkillMeta: Array<{ name: string; description: string }> }> {
  const files: Record<string, string> = {};
  const userSkillMeta: Array<{ name: string; description: string }> = [];

  if (userId) {
    try {
      const userResult = await dbQuery<{name: string; description: string; content: string}>(
        "SELECT name, description, content FROM deep_user_skills WHERE user_id = $1",
        [userId]
      );
      for (const row of userResult.rows) {
        const safeDesc = JSON.stringify(row.description);
        files[`/skills/${row.name}/SKILL.md`] =
          `---\nname: ${row.name}\ndescription: ${safeDesc}\n---\n\n${row.content}`;
        userSkillMeta.push({ name: row.name, description: row.description });
      }
    } catch (err) {
      console.warn("[deep-agent] Failed to load user skills:", err);
    }
  }

  cachedUserSkillMeta = userSkillMeta;
  return { files, userSkillMeta };
}

export const deepAgentToolRetry = toolRetryMiddleware({
  maxRetries: 2,
  tools: SQL_TOOL_NAMES,
});

export const SUPERVISOR_MIDDLEWARE = [
  schemaContextMiddleware,
  userContextMiddleware,
];

export const SUBAGENT_MIDDLEWARE = [
  schemaContextMiddleware,
  sqlGuardrailMiddleware,
  deepAgentToolRetry,
];
