import { StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getConnectionString, onPoolRefresh, query as dbQuery } from "../db/connection";
import { AgentState } from "./state";
import { loadContext } from "./nodes/load-context";
import { router } from "./nodes/router";
import { dataAnalyst } from "./nodes/data-analyst";
import { responseGenerator } from "./nodes/response-generator";

let checkpointer: PostgresSaver | null = null;
let compiled: Awaited<ReturnType<typeof compileGraph>> | null = null;
let callbackRegistered = false;

function buildGraph() {
  return new StateGraph(AgentState)
    .addNode("load_context", loadContext)
    .addNode("router", router, { ends: ["data_analyst", "response_generator", "__end__"] })
    .addNode("data_analyst", dataAnalyst)
    .addNode("response_generator", responseGenerator)

    .addEdge("__start__", "load_context")
    .addEdge("load_context", "router")

    .addEdge("data_analyst", "response_generator")

    .addEdge("response_generator", "__end__");
}

export function resetCheckpointer(): void {
  checkpointer = null;
  compiled = null;
}

async function getCheckpointer(): Promise<PostgresSaver> {
  if (!checkpointer) {
    if (!callbackRegistered) {
      onPoolRefresh(resetCheckpointer);
      callbackRegistered = true;
    }
    const connString = getConnectionString();
    checkpointer = PostgresSaver.fromConnString(connString);
    let tableCount = 0;
    try {
      const { rows } = await dbQuery<{ cnt: number }>(
        `SELECT count(*)::int as cnt FROM information_schema.tables 
         WHERE table_schema = 'public' 
         AND table_name IN ('checkpoints', 'checkpoint_blobs', 'checkpoint_writes')`
      );
      tableCount = rows[0].cnt;
    } catch (err) {
      console.warn("[checkpointer] Could not check existing tables, will attempt setup:", err instanceof Error ? err.message : err);
    }
    if (tableCount < 3) {
      console.log(`[checkpointer] Running setup — found ${tableCount}/3 checkpoint tables`);
      await checkpointer.setup();
    } else {
      console.log("[checkpointer] All checkpoint tables exist — skipping setup");
    }
  }
  return checkpointer;
}

async function compileGraph() {
  const graph = buildGraph();
  const saver = await getCheckpointer();
  return graph.compile({ checkpointer: saver });
}

export async function getCompiledGraph() {
  if (!compiled) {
    try {
      compiled = await compileGraph();
    } catch (err) {
      console.error("Graph compilation failed, resetting checkpointer:", err);
      checkpointer = null;
      compiled = null;
      compiled = await compileGraph();
    }
  }
  return compiled;
}
