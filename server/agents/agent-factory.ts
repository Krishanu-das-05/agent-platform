import { v4 as uuidv4 } from "uuid";
import type { AgentSpecialization, SubagentResult } from "../agent-runtime/types";
import { AgentRuntime, createDbStatePersister } from "../agent-runtime/runtime";
import { createGovernanceGate } from "../governance/gate";
import { getSpecialistConfig } from "./specialist/specialist-config";
import { SpecialistLLM } from "./specialist/specialist-llm";
import { getSchemaContext } from "../deep-agent/context/schema-context";

// ---------------------------------------------------------------------------
// Agent Factory — Creates specialist AgentRuntime instances
// ---------------------------------------------------------------------------

let cachedSchemaContext: { data: string; expiresAt: number } | null = null;
const SCHEMA_CACHE_TTL = 60 * 60 * 1000; // 1 hour

async function getOrBuildSchemaContext(): Promise<string> {
  if (cachedSchemaContext && Date.now() < cachedSchemaContext.expiresAt) {
    return cachedSchemaContext.data;
  }
  const data = await getSchemaContext();
  cachedSchemaContext = { data, expiresAt: Date.now() + SCHEMA_CACHE_TTL };
  return data;
}

export async function createSpecialist(
  specialization: AgentSpecialization,
  objective: string,
  parentContext: { userId: string; threadId: string; parentTaskId: string }
): Promise<AgentRuntime> {
  const config = getSpecialistConfig(specialization);
  const schemaContext = await getOrBuildSchemaContext();
  const llm = new SpecialistLLM(config, schemaContext);
  const gate = createGovernanceGate(0); // Subagents max tier 0 (read-only)
  const persister = createDbStatePersister();

  return new AgentRuntime(
    {
      taskType: "subagent_investigation",
      objective,
      userId: parentContext.userId,
      threadId: parentContext.threadId,
      agentId: specialization,
      modelPreset: "standard",
      parentTaskId: parentContext.parentTaskId,
    },
    llm,
    gate,
    persister
  );
}

export async function runSpecialist(
  specialization: AgentSpecialization,
  objective: string,
  parentContext: { userId: string; threadId: string; parentTaskId: string },
  timeoutMs: number = 120_000
): Promise<SubagentResult> {
  const startMs = Date.now();

  try {
    const runtime = await createSpecialist(specialization, objective, parentContext);

    const result = await Promise.race([
      runtime.run(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Subagent timeout")), timeoutMs)
      ),
    ]);

    return {
      agentId: runtime.getTaskId(),
      specialization,
      findings: result.findings,
      summary: result.summary,
      confidence: result.confidence,
      iterationsUsed: result.totalIterations,
      durationMs: Date.now() - startMs,
    };
  } catch (err) {
    return {
      agentId: uuidv4(),
      specialization,
      findings: [],
      summary: `${specialization} failed: ${err instanceof Error ? err.message : "Unknown error"}`,
      confidence: 0,
      iterationsUsed: 0,
      durationMs: Date.now() - startMs,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runSpecialistsParallel(
  tasks: Array<{ specialization: AgentSpecialization; objective: string }>,
  parentContext: { userId: string; threadId: string; parentTaskId: string },
  maxConcurrent: number = 4
): Promise<SubagentResult[]> {
  const capped = tasks.slice(0, maxConcurrent);

  const promises = capped.map((task) =>
    runSpecialist(task.specialization, task.objective, parentContext)
  );

  const settled = await Promise.allSettled(promises);

  return settled.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    return {
      agentId: uuidv4(),
      specialization: capped[i].specialization,
      findings: [],
      summary: `Agent failed: ${result.reason}`,
      confidence: 0,
      iterationsUsed: 0,
      durationMs: 0,
      error: String(result.reason),
    };
  });
}
