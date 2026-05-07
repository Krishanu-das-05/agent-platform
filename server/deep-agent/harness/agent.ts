import {
  createDeepAgent,
  StateBackend,
  type FileData,
  type SubAgent,
} from "deepagents";
import { toolStrategy } from "langchain";
import pg from "pg";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getConnectionString, onPoolRefresh } from "../../db/connection";
import { createModelWithFallbacks } from "../config/models";
import type { ReasoningEffort } from "../config/models";
import { buildSupervisorPrompt } from "../prompts/supervisor";
import { buildSubagentDefinitions } from "../subagents/definitions";
import { SUPERVISOR_TOOLS } from "../registry";
import { userContextSchema } from "../schemas/context";
import { DeepResponseSchema } from "../schemas/response";
import { SUPERVISOR_MIDDLEWARE, SUBAGENT_MIDDLEWARE } from "./middleware";

export type DeepAgentInstance = Awaited<ReturnType<typeof createDeepAgent>>;
let agentInstance: DeepAgentInstance | null = null;
let agentReasoningEffort: ReasoningEffort | undefined;
let postgresSaver: PostgresSaver | null = null;

function createFileData(content: string): FileData {
  const now = new Date().toISOString();
  return {
    content: content.split("\n"),
    created_at: now,
    modified_at: now,
  };
}

async function initPersistence(): Promise<{
  saver: PostgresSaver;
}> {
  if (postgresSaver) {
    return { saver: postgresSaver };
  }

  const connString = getConnectionString();
  const pool = new pg.Pool({
    connectionString: connString,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  pool.on('error', (err) => {
    console.error('[deep-agent-checkpointer] Idle client error:', err.message);
  });

  postgresSaver = new PostgresSaver(pool);
  await postgresSaver.setup();

  onPoolRefresh(() => {
    console.log("[deep-agent] Pool refreshed, reinitializing persistence...");
    const oldSaver = postgresSaver;
    postgresSaver = null;
    agentInstance = null;
    if (oldSaver) {
      setTimeout(() => {
        Promise.resolve((oldSaver as any).end?.()).catch(() => {});
      }, 30_000);
    }
  });

  console.log("[deep-agent] PostgresSaver initialized");
  return { saver: postgresSaver };
}

export async function getDeepAgent(options?: { reasoningEffort?: ReasoningEffort }) {
  const effort = options?.reasoningEffort;

  if (agentInstance && agentReasoningEffort === effort) return agentInstance;

  if (effort !== agentReasoningEffort) {
    agentInstance = null;
    agentReasoningEffort = effort;
  }

  const { saver } = await initPersistence();
  const definitions = buildSubagentDefinitions();
  const subagents: SubAgent[] = definitions.map((def) => ({
    name: def.name,
    description: def.description,
    systemPrompt: def.systemPrompt,
    tools: def.tools as any[],
    model: def.model,
    skills: ["/skills/"],
    middleware: [...SUBAGENT_MIDDLEWARE],
  }));

  agentInstance = createDeepAgent({
    name: "factorymind-deep-analyst",
    model: createModelWithFallbacks("supervisor", { reasoningEffort: effort }),
    systemPrompt: buildSupervisorPrompt(),
    tools: SUPERVISOR_TOOLS as any[],
    responseFormat: toolStrategy(DeepResponseSchema) as any,
    contextSchema: userContextSchema,
    checkpointer: saver,
    backend: (config: { state: unknown }) =>
      new StateBackend({ state: config.state }),
    skills: ["/skills/"],
    subagents,
    middleware: [...SUPERVISOR_MIDDLEWARE],
    interruptOn: {},
  });

  console.log("[deep-agent] Agent harness created successfully");
  return agentInstance;
}

export { createFileData, initPersistence };
