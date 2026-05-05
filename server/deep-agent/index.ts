import { getDeepAgent, initPersistence } from "./harness/agent";
import { seedSystemSkills } from "./skills/seed-data";
import { startPrecomputeScheduler } from "./scorecards/precompute-runner";

export async function initializeDeepAgent(): Promise<void> {
  console.log("[deep-agent] Initializing Deep Agent harness...");

  try {
    await initPersistence();
    console.log("[deep-agent] Persistence layer ready");

    await seedSystemSkills();
    console.log("[deep-agent] System skills seeded");

    await getDeepAgent();
    console.log("[deep-agent] Deep Agent harness ready");

    startPrecomputeScheduler();
  } catch (err) {
    console.error("[deep-agent] Initialization failed:", err);
    throw err;
  }
}

export { getDeepAgent } from "./harness/agent";
export type { DeepResponse, DeepResponseBlock } from "./schemas/response";
export type { UserContext, DeepAgentCustomEvent } from "./schemas/context";
