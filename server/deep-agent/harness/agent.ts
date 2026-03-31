import {
  createDeepAgent,
  StateBackend,
  type FileData,
  type SubAgent,
} from "deepagents";
import { toolStrategy } from "langchain";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getConnectionString, onPoolRefresh } from "../../db/connection";
import { createModelWithFallbacks } from "../config/models";
import type { ReasoningEffort } from "../config/models";
import { SUPERVISOR_PROMPT } from "../prompts/supervisor";
import { lookupFaultCode } from "../tools/lookup-fault-code";
import { saveUserSkill } from "../tools/save-skill";
import { getKpiAnalyst, getDowntimeAnalyst, getScrewingAgent } from "../subagents/definitions";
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

  postgresSaver = PostgresSaver.fromConnString(connString);
  await postgresSaver.setup();

  onPoolRefresh(() => {
    console.log("[deep-agent] Pool refreshed, reinitializing persistence...");
    const oldSaver = postgresSaver;
    postgresSaver = null;
    agentInstance = null;
    if (oldSaver) {
      Promise.resolve((oldSaver as any).end?.()).catch(() => {});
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
  const kpiAnalyst = getKpiAnalyst();
  const downtimeAnalyst = getDowntimeAnalyst();
  const screwingAgent = getScrewingAgent();
  const subagents: SubAgent[] = [
    {
      name: kpiAnalyst.name,
      description: kpiAnalyst.description,
      systemPrompt: kpiAnalyst.systemPrompt,
      tools: kpiAnalyst.tools as any[],
      model: kpiAnalyst.model,
      skills: ["/skills/"],
      middleware: [...SUBAGENT_MIDDLEWARE],
    },
    {
      name: downtimeAnalyst.name,
      description: downtimeAnalyst.description,
      systemPrompt: downtimeAnalyst.systemPrompt,
      tools: downtimeAnalyst.tools as any[],
      model: downtimeAnalyst.model,
      skills: ["/skills/"],
      middleware: [...SUBAGENT_MIDDLEWARE],
    },
    {
      name: screwingAgent.name,
      description: screwingAgent.description,
      systemPrompt: screwingAgent.systemPrompt,
      tools: screwingAgent.tools as any[],
      model: screwingAgent.model,
      skills: ["/skills/"],
      middleware: [...SUBAGENT_MIDDLEWARE],
    },
  ];

  agentInstance = createDeepAgent({
    name: "factorymind-deep-analyst",
    model: createModelWithFallbacks("supervisor", { reasoningEffort: effort }),
    systemPrompt: SUPERVISOR_PROMPT,
    tools: [lookupFaultCode, saveUserSkill] as any[],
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
