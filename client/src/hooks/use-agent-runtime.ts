import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { v4 as uuidv4 } from "uuid";
import type { DeepResponseBlock } from "@shared/schema";

export type AgentEventType =
  | "task_accepted"
  | "runtime_event"
  | "task_complete"
  | "task_error";

export interface RuntimeEventData {
  type: string;
  [key: string]: unknown;
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  blocks?: DeepResponseBlock[] | null;
  timestamp: Date;
  taskId?: string;
  confidence?: number;
  iterations?: number;
  status?: "streaming" | "complete" | "error";
  followUpQuestions?: string[];
}

export interface AgentTaskState {
  taskId: string | null;
  agentId: string | null;
  status: "idle" | "running" | "waiting_approval" | "complete" | "error";
  iteration: number;
  confidence: number;
  plan: string;
  toolName: string | null;
  subagents: Array<{ id: string; specialization: string; status: string }>;
  checkpointOffer: { partialFindings: string[]; elapsed: number } | null;
}

interface UseAgentRuntimeOptions {
  userId?: string;
  onEvent?: (event: RuntimeEventData) => void;
  externalMessages?: AgentMessage[];
  setExternalMessages?: Dispatch<SetStateAction<AgentMessage[]>>;
  threadId?: string;
}

const MAX_RECONNECT_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 1000;

export function useAgentRuntime(options: UseAgentRuntimeOptions = {}) {
  const { userId = "local-user", onEvent, externalMessages, setExternalMessages, threadId: externalThreadId } = options;
  const wsRef = useRef<WebSocket | null>(null);
  const [internalMessages, setInternalMessages] = useState<AgentMessage[]>([]);
  const messages = externalMessages ?? internalMessages;
  const setMessages = setExternalMessages ?? setInternalMessages;
  const [taskState, setTaskState] = useState<AgentTaskState>({
    taskId: null,
    agentId: null,
    status: "idle",
    iteration: 0,
    confidence: 0,
    plan: "",
    toolName: null,
    subagents: [],
    checkpointOffer: null,
  });
  const [isConnected, setIsConnected] = useState(false);
  const reconnectAttemptRef = useRef(0);
  const pendingTaskRef = useRef<{ objective: string; taskType: string; history: Array<{ role: string; content: string }> } | null>(null);

  const cleanup = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsConnected(false);
  }, []);

  const buildHistory = useCallback((): Array<{ role: string; content: string }> => {
    return messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));
  }, [messages]);

  const connectAndSend = useCallback(
    (objective: string, taskType: string, history: Array<{ role: string; content: string }>, mode?: string, workflowId?: string | null) => {
      cleanup();
      reconnectAttemptRef.current = 0;
      pendingTaskRef.current = { objective, taskType, history };

      const threadId = externalThreadId || uuidv4();
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/api/agent/ws`,
        []
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        reconnectAttemptRef.current = 0;
        ws.send(
          JSON.stringify({
            type: "start_task",
            threadId,
            objective,
            taskType,
            modelPreset: "standard",
            history,
            mode: mode || "agent",
            workflowId: workflowId || undefined,
            userContext: {
              selectedDay: null,
              selectedStation: null,
              selectedType: null,
              selectedHour: null,
              dateRange: null,
              currentPage: "chat",
              language: "en",
            },
          })
        );
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          handleMessage(msg);
          onEvent?.(msg);
        } catch {
          // ignore parse errors
        }
      };

      ws.onerror = () => {
        setTaskState((s) => ({ ...s, status: "error" }));
        setMessages((prev) => [
          ...prev,
          {
            id: uuidv4(),
            role: "assistant",
            content: "Connection failed. The server may be starting up — please try again in a moment.",
            timestamp: new Date(),
            status: "error",
          },
        ]);
        setIsConnected(false);
      };

      ws.onclose = (event) => {
        setIsConnected(false);
        if (event.code !== 1000 && taskState.status === "running") {
          if (reconnectAttemptRef.current < MAX_RECONNECT_ATTEMPTS && pendingTaskRef.current) {
            const attempt = reconnectAttemptRef.current++;
            const delay = BASE_BACKOFF_MS * Math.pow(2, attempt);
            setTimeout(() => {
              if (pendingTaskRef.current) {
                const { objective: obj, taskType: tt, history: hist } = pendingTaskRef.current;
                connectAndSend(obj, tt, hist);
              }
            }, delay);
            return;
          }
          setTaskState((s) => {
            if (s.status === "running") {
              setMessages((prev) => [
                ...prev,
                {
                  id: uuidv4(),
                  role: "assistant",
                  content: "Connection lost. The task may have timed out — please try again.",
                  timestamp: new Date(),
                  status: "error",
                },
              ]);
              return { ...s, status: "error" };
            }
            return s;
          });
        }
      };
    },
    [cleanup, onEvent, taskState.status]
  );

  const sendTask = useCallback(
    (objective: string, taskType: string = "conversational_query", mode?: string, workflowId?: string | null) => {
      const userMsg: AgentMessage = {
        id: uuidv4(),
        role: "user",
        content: objective,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      setTaskState({
        taskId: null,
        agentId: null,
        status: "running",
        iteration: 0,
        confidence: 0,
        plan: "",
        toolName: null,
        subagents: [],
        checkpointOffer: null,
      });

      const history = buildHistory();
      connectAndSend(objective, taskType, history, mode, workflowId);
    },
    [connectAndSend, buildHistory, setMessages]
  );

  const handleMessage = useCallback((msg: { type: string; data: any }) => {
    switch (msg.type) {
      case "task_accepted":
        setTaskState((s) => ({
          ...s,
          taskId: msg.data.taskId,
          agentId: msg.data.agentId,
        }));
        break;

      case "runtime_event":
        handleRuntimeEvent(msg.data);
        break;

      case "task_complete":
        handleTaskComplete(msg.data);
        break;

      case "task_error":
        setTaskState((s) => ({ ...s, status: "error" }));
        setMessages((prev) => [
          ...prev,
          {
            id: uuidv4(),
            role: "assistant",
            content: `Error: ${msg.data.error}`,
            timestamp: new Date(),
            status: "error",
          },
        ]);
        break;
    }
  }, []);

  const handleRuntimeEvent = useCallback((event: RuntimeEventData) => {
    switch (event.type) {
      case "reasoning":
        setTaskState((s) => ({
          ...s,
          iteration: event.iteration as number,
          plan: event.plan as string,
        }));
        break;

      case "tool_selected":
        setTaskState((s) => ({ ...s, toolName: event.toolName as string }));
        break;

      case "tool_executed":
        setTaskState((s) => ({ ...s, toolName: null }));
        break;

      case "observation":
        setTaskState((s) => ({
          ...s,
          confidence: event.confidence as number,
          iteration: event.iteration as number,
        }));
        break;

      case "subagent_spawned":
        setTaskState((s) => ({
          ...s,
          subagents: [
            ...s.subagents,
            {
              id: event.agentId as string,
              specialization: event.specialization as string,
              status: "running",
            },
          ],
        }));
        break;

      case "subagent_done":
        setTaskState((s) => ({
          ...s,
          subagents: s.subagents.map((sa) =>
            sa.id === event.agentId ? { ...sa, status: "complete" } : sa
          ),
        }));
        break;

      case "gate_escalated":
        setTaskState((s) => ({ ...s, status: "waiting_approval" }));
        break;

      case "task_resumed":
        setTaskState((s) => ({ ...s, status: "running" }));
        break;

      case "checkpoint_offer":
        setTaskState((s) => ({
          ...s,
          checkpointOffer: {
            partialFindings: event.partialFindings as string[],
            elapsed: event.elapsed as number,
          },
        }));
        break;

      case "workflow_executing":
        setTaskState((s) => ({ ...s, plan: `Running workflow: ${event.name}` }));
        break;
    }
  }, []);

  const handleTaskComplete = useCallback((data: any) => {
    setTaskState((s) => ({ ...s, status: "complete", toolName: null, checkpointOffer: null }));
    pendingTaskRef.current = null;

    const assistantMsg: AgentMessage = {
      id: uuidv4(),
      role: "assistant",
      content: data.summary || "Analysis complete.",
      blocks: data.blocks || null,
      timestamp: new Date(),
      taskId: data.taskId,
      confidence: data.confidence,
      iterations: data.totalIterations,
      status: "complete",
      followUpQuestions: data.followUpQuestions || undefined,
    };
    setMessages((prev) => [...prev, assistantMsg]);
  }, []);

  const approveAction = useCallback(
    (decision: "approve" | "reject", reason?: string) => {
      if (wsRef.current?.readyState === WebSocket.OPEN && taskState.taskId) {
        wsRef.current.send(
          JSON.stringify({
            type: "approve_action",
            taskId: taskState.taskId,
            decision,
            modification: reason,
          })
        );
        if (decision === "approve") {
          setTaskState((s) => ({ ...s, status: "running" }));
        }
      }
    },
    [taskState.taskId]
  );

  const acceptCheckpoint = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && taskState.taskId) {
      wsRef.current.send(
        JSON.stringify({ type: "checkpoint_accept", taskId: taskState.taskId })
      );
      setTaskState((s) => ({ ...s, checkpointOffer: null }));
    }
  }, [taskState.taskId]);

  const cancelTask = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && taskState.taskId) {
      wsRef.current.send(
        JSON.stringify({ type: "cancel_task", taskId: taskState.taskId })
      );
    }
    pendingTaskRef.current = null;
    setTaskState((s) => ({ ...s, status: "idle" }));
  }, [taskState.taskId]);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setTaskState({
      taskId: null,
      agentId: null,
      status: "idle",
      iteration: 0,
      confidence: 0,
      plan: "",
      toolName: null,
      subagents: [],
      checkpointOffer: null,
    });
    const newId = crypto.randomUUID();
    localStorage.setItem("fm_thread_id", newId);
  }, [setMessages]);

  return {
    messages,
    taskState,
    isConnected,
    sendTask,
    approveAction,
    acceptCheckpoint,
    cancelTask,
    clearMessages,
    cleanup,
  };
}
