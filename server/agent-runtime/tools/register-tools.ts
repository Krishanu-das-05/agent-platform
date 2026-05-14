// This file is kept for backward compatibility but now delegates to domain layer.
// The actual tool registration happens in server/agent-runtime/index.ts via initAgentRuntime.
// Direct import of registerAllTools is no longer the primary path, but kept working.

import { getToolRegistry } from "../tool-registry";
import { TOOL_DEFINITIONS } from "../../domain/factorymind/tools";
import { delegateTool, delegateParallelTool } from "../../agents/tools/delegate-tools";

export async function registerAllTools(): Promise<void> {
  const registry = getToolRegistry();

  for (const toolDef of TOOL_DEFINITIONS) {
    await registry.register(toolDef as any);
  }

  await registry.register(delegateTool);
  await registry.register(delegateParallelTool);

  console.log(`[agent-runtime] Registered ${registry.getCount()} tools`);
}
