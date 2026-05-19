// This file is kept for backward compatibility but now delegates to domain layer.
// The actual tool registration happens in server/agent-runtime/index.ts via initAgentRuntime.

import { getToolRegistry } from "../tool-registry";
import { delegateTool, delegateParallelTool } from "../../agents/tools/delegate-tools";

export async function registerAllTools(): Promise<void> {
  const registry = getToolRegistry();

  // Domain tools are registered by initAgentRuntime via the active domain config.
  // This function only registers the platform-level delegation tools.
  await registry.register(delegateTool);
  await registry.register(delegateParallelTool);

  console.log(`[agent-runtime] Registered ${registry.getCount()} tools`);
}
