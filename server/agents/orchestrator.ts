import type { AgentSpecialization } from "../agent-runtime/types";
import { AgentRuntime } from "../agent-runtime/runtime";
import { createGovernanceGate } from "../platform/governance/gate";
import { createRuntimeLLM } from "../agent-runtime/llm";
import { setDelegationContext } from "./tools/delegate-tools";

// ---------------------------------------------------------------------------
// Orchestrator — Creates an orchestrator AgentRuntime for deep investigations
// ---------------------------------------------------------------------------

export function createOrchestrator(params: {
  objective: string;
  userId: string;
  threadId: string;
  parentTaskId?: string;
}): AgentRuntime {
  const gate = createGovernanceGate(1); // Orchestrator can use Tier 0 + Tier 1 tools
  const llm = createRuntimeLLM("standard", "orchestrator");

  const runtime = new AgentRuntime(
    {
      taskType: "deep_investigation",
      objective: params.objective,
      userId: params.userId,
      threadId: params.threadId,
      agentId: "orchestrator",
      modelPreset: "standard",
      parentTaskId: params.parentTaskId,
    },
    llm,
    gate
  );

  // Set the delegation context so delegate tools know the parent task
  setDelegationContext({
    userId: params.userId,
    threadId: params.threadId,
    parentTaskId: runtime.getTaskId(),
  });

  return runtime;
}
