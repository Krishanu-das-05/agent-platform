import { AIMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { dispatchCustomEvent } from "@langchain/core/callbacks/dispatch";
import { AgentState } from "../state";
import { MODELS, ROUTER_ACTIONS } from "../config";
import { sanitizeMessages } from "../utils";
import { createModel } from "../openai";
import { ROUTER_SYSTEM_PROMPT, routerTools } from "../prompts/router";

export async function router(state: typeof AgentState.State) {
  await dispatchCustomEvent("agent_progress", {
    step: "router",
    message: "Analyzing your question...",
  });

  const model = createModel({ modelName: MODELS.router }).bindTools(routerTools);

  const systemMessage = new SystemMessage(ROUTER_SYSTEM_PROMPT);

  const messagesForRouter = [
    systemMessage,
    ...sanitizeMessages(state.messages),
  ];

  const response = await model.invoke(messagesForRouter);

  const toolCall = response.tool_calls?.[0];
  
  if (!toolCall) {
    return new Command({
      update: {
        routerAction: ROUTER_ACTIONS.RESPOND_DIRECTLY,
        dataRequest: null,
      },
      goto: "response_generator",
    });
  }

  const action = toolCall.name;
  const args = toolCall.args as Record<string, unknown>;

  const toolResponseMessages = response.tool_calls!.map(
    (tc) =>
      new ToolMessage({
        content: JSON.stringify({ status: "routed", action: tc.name }),
        tool_call_id: tc.id || `router_${Date.now()}`,
      })
  );

  switch (action) {
    case "analyze_data":
      return new Command({
        update: {
          routerAction: ROUTER_ACTIONS.ANALYZE_DATA,
          dataRequest: args.refined_question || args.reasoning,
          sqlQueries: [],
          analystFindings: null,
          messages: [response, ...toolResponseMessages],
        },
        goto: "data_analyst",
      });

    case "respond_directly":
      return new Command({
        update: {
          routerAction: ROUTER_ACTIONS.RESPOND_DIRECTLY,
          dataRequest: null,
          messages: [response, ...toolResponseMessages],
        },
        goto: "response_generator",
      });

    case "ask_clarification": {
      const clarification = args.clarification_question || "Could you provide more details?";
      
      return new Command({
        update: {
          routerAction: ROUTER_ACTIONS.ASK_CLARIFICATION,
          messages: [response, ...toolResponseMessages, new AIMessage(clarification)],
        },
        goto: "__end__",
      });
    }

    default:
      return new Command({
        update: {
          routerAction: ROUTER_ACTIONS.RESPOND_DIRECTLY,
          dataRequest: null,
          messages: [response, ...toolResponseMessages],
        },
        goto: "response_generator",
      });
  }
}
