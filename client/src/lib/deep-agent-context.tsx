import {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import { useVariance } from "@/lib/variance-context";
import { useLocation } from "wouter";
import { getUserId } from "@/lib/copilot-utils";
import type { DeepResponse, DeepResponseBlock } from "@shared/schema";
import { getToolDisplayName } from "@/lib/reasoning-utils";
import { queryClient } from "@/lib/queryClient";

const THREADS_QUERY_KEY = ["/api/deep-agent/threads"];

export interface LoadedSkills {
  systemSkills: string[];
  userSkills: string[];
}

export interface DeepMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  blocks?: DeepResponseBlock[] | null;
  confidence?: "high" | "medium" | "low" | null;
  followUpQuestions?: string[] | null;
  partial?: boolean;
  timestamp: Date;
}

export interface CheckpointOffer {
  elapsed: number;
  completedSubagents: string[];
  pendingSubagents: string[];
}

export interface SubagentState {
  name: string;
  status: "pending" | "running" | "complete" | "error";
  startedAt: number;
  messages: { role: string; content: string }[];
  toolCalls: { name: string; args: string; result?: string }[];
  description?: string;
  error?: string;
  slow?: boolean;
  invocation: number;
}

export interface ToolProgressItem {
  id: string;
  type: string;
  status: "executing" | "complete" | "error";
  toolName?: string;
  query?: string;
  rowCount?: number;
  error?: string;
  timestamp: number;
  agent?: string;
  subagentKey?: string;
}

export interface ResearchStep {
  text: string;
  status: "pending" | "in_progress" | "complete";
}

export interface ActivityEntry {
  id: string;
  timestamp: number;
  type: "tool" | "delegation" | "result" | "error" | "plan" | "info";
  label: string;
  detail?: string;
  agent?: string;
  subagentKey?: string;
  status?: "running" | "complete" | "error";
}

export interface ReasoningEntry {
  id: string;
  agent: string | null;
  subagentKey?: string;
  content: string;
  timestamp: number;
  isSeparator?: boolean;
}

export interface ClarificationState {
  question: string;
  options: string[];
  allowFreeText: boolean;
  allowSkip: boolean;
}

interface DeepAgentContextType {
  messages: DeepMessage[];
  inputValue: string;
  setInputValue: (v: string) => void;
  isStreaming: boolean;
  error: string | null;
  threadId: string | null;
  subagents: Map<string, SubagentState>;
  toolProgress: ToolProgressItem[];
  researchPlan: ResearchStep[];
  streamingContent: string;
  clarification: ClarificationState | null;
  activityLog: ActivityEntry[];
  reasoningContent: string;
  reasoningEntries: ReasoningEntry[];
  hasCompletedAnalysis: boolean;
  checkpointOffer: CheckpointOffer | null;
  loadedSkills: LoadedSkills | null;
  savedSkills: string[];
  sendMessage: (text?: string) => void;
  createThread: () => Promise<void>;
  handleNewChat: () => void;
  loadThread: (threadId: string, messages: DeepMessage[]) => void;
  respondToClarification: (response: string) => void;
  skipClarification: () => void;
  sendContinue: () => void;
  sendSynthesizePartial: () => void;
  loadPrecomputedResult: (scorecardId: string, question: string) => Promise<boolean>;
}

const DeepAgentContext = createContext<DeepAgentContextType | null>(null);

export function useDeepAgent() {
  const ctx = useContext(DeepAgentContext);
  if (!ctx) throw new Error("useDeepAgent must be used within DeepAgentProvider");
  return ctx;
}

export function DeepAgentProvider({ children }: { children: ReactNode }) {
  const { selectedDay, selectedStation, selectedType, selectedHour } = useVariance();
  const [pathname] = useLocation();

  const [messages, setMessages] = useState<DeepMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [subagents, setSubagents] = useState<Map<string, SubagentState>>(new Map());
  const [toolProgress, setToolProgress] = useState<ToolProgressItem[]>([]);
  const [researchPlan, setResearchPlan] = useState<ResearchStep[]>([]);
  const [streamingContent, setStreamingContent] = useState("");
  const [clarification, setClarification] = useState<ClarificationState | null>(null);
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([]);
  const [reasoningContent, setReasoningContent] = useState("");
  const [reasoningEntries, setReasoningEntries] = useState<ReasoningEntry[]>([]);
  const [hasCompletedAnalysis, setHasCompletedAnalysis] = useState(false);
  const [checkpointOffer, setCheckpointOffer] = useState<CheckpointOffer | null>(null);
  const [loadedSkills, setLoadedSkills] = useState<LoadedSkills | null>(null);
  const [savedSkills, setSavedSkills] = useState<string[]>([]);

  const reasoningRef = useRef("");
  const reasoningEntriesRef = useRef<ReasoningEntry[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const streamMsgIdRef = useRef<string | null>(null);
  const streamingContentRef = useRef("");
  const activeToolCallsRef = useRef<Map<string, string>>(new Map());
  const subagentInvocationCountRef = useRef<Map<string, number>>(new Map());
  const activeSubagentKeyRef = useRef<string | null>(null);
  const agentToKeyMapRef = useRef<Map<string, string>>(new Map());

  const cleanupWs = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cleanupWs();
  }, [cleanupWs]);

  const createThread = useCallback(async () => {
    try {
      const res = await fetch("/api/deep-agent/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": getUserId(),
        },
        body: JSON.stringify({ title: "Deep analysis" }),
      });
      const data = await res.json();
      setThreadId(data.threadId);
    } catch (err) {
      console.error("Failed to create deep thread:", err);
    }
  }, []);

  const handleNewChat = useCallback(() => {
    cleanupWs();
    setMessages([]);
    setError(null);
    setSubagents(new Map());
    setToolProgress([]);
    setResearchPlan([]);
    setStreamingContent("");
    setClarification(null);
    setCheckpointOffer(null);
    setActivityLog([]);
    setReasoningContent("");
    setReasoningEntries([]);
    setHasCompletedAnalysis(false);
    setLoadedSkills(null);
    setSavedSkills([]);
    setThreadId(null);
    setIsStreaming(false);
    streamingContentRef.current = "";
    reasoningRef.current = "";
    reasoningEntriesRef.current = [];
    activeToolCallsRef.current = new Map();
    subagentInvocationCountRef.current = new Map();
    activeSubagentKeyRef.current = null;
    agentToKeyMapRef.current = new Map();
    queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
  }, [cleanupWs]);

  const loadThread = useCallback((loadThreadId: string, loadedMessages: DeepMessage[]) => {
    cleanupWs();
    setMessages(loadedMessages);
    setThreadId(loadThreadId);
    setError(null);
    setSubagents(new Map());
    setToolProgress([]);
    setResearchPlan([]);
    setStreamingContent("");
    setClarification(null);
    setCheckpointOffer(null);
    setActivityLog([]);
    setReasoningContent("");
    setReasoningEntries([]);
    setHasCompletedAnalysis(true);
    setLoadedSkills(null);
    setSavedSkills([]);
    setIsStreaming(false);
    streamingContentRef.current = "";
    reasoningRef.current = "";
    reasoningEntriesRef.current = [];
    activeToolCallsRef.current = new Map();
    subagentInvocationCountRef.current = new Map();
    activeSubagentKeyRef.current = null;
    agentToKeyMapRef.current = new Map();
  }, [cleanupWs]);

  const processStreamEvent = useCallback((event: Record<string, unknown>) => {
    const type = event.type as string;

    switch (type) {
      case "stream_start":
        setIsStreaming(true);
        setError(null);
        setSubagents(new Map());
        setToolProgress([]);
        setResearchPlan([]);
        setStreamingContent("");
        setClarification(null);
        setCheckpointOffer(null);
        setActivityLog([]);
        setHasCompletedAnalysis(false);
        streamingContentRef.current = "";
        activeToolCallsRef.current = new Map();
        subagentInvocationCountRef.current = new Map();
        activeSubagentKeyRef.current = null;
        agentToKeyMapRef.current = new Map();
        if (reasoningEntriesRef.current.length > 0) {
          const sep: ReasoningEntry = {
            id: `sep-${Date.now()}`,
            agent: null,
            content: "",
            timestamp: Date.now(),
            isSeparator: true,
          };
          reasoningEntriesRef.current = [...reasoningEntriesRef.current, sep];
          setReasoningEntries(reasoningEntriesRef.current);
        }
        reasoningRef.current = "";
        setReasoningContent("");
        break;

      case "messages": {
        const msgs = event.messages as { role: string; content: string; name?: string; isChunk?: boolean }[];
        const activeSubagent = event.activeSubagent as string | undefined;

        if (activeSubagent) {
          setSubagents((prev) => {
            const next = new Map(prev);
            const key = findActiveSubagentKey(next, activeSubagent);
            if (!key) return prev;
            const existing = next.get(key);
            if (!existing) return prev;

            const chunkContent = msgs
              .filter(m => m.isChunk && m.content)
              .map(m => m.content)
              .join("");
            if (chunkContent) {
              const lastMsg = existing.messages[existing.messages.length - 1];
              if (lastMsg && lastMsg.role === "assistant") {
                const updatedMessages = [...existing.messages];
                updatedMessages[updatedMessages.length - 1] = {
                  ...lastMsg,
                  content: lastMsg.content + chunkContent,
                };
                next.set(key, { ...existing, messages: updatedMessages });
              } else {
                next.set(key, {
                  ...existing,
                  messages: [...existing.messages, { role: "assistant", content: chunkContent }],
                });
              }
            }
            return next;
          });
        } else {
          const chunkContent = msgs
            .filter(m => m.isChunk && m.role === "assistant" && m.content)
            .map(m => m.content)
            .join("");
          if (chunkContent) {
            streamingContentRef.current += chunkContent;
            setStreamingContent(streamingContentRef.current);
          }
        }
        break;
      }

      case "subagent_start": {
        const subType = (event.subagentType as string) || "general-purpose";
        const desc = (event.description as string) || "";
        const agentLabel = subType.replace(/_/g, " ");

        const prevCount = subagentInvocationCountRef.current.get(subType) || 0;
        const invocation = prevCount + 1;
        subagentInvocationCountRef.current.set(subType, invocation);
        const compositeKey = `${subType}:${invocation}`;
        activeSubagentKeyRef.current = compositeKey;
        agentToKeyMapRef.current.set(subType, compositeKey);

        setSubagents((prev) => {
          const next = new Map(prev);
          next.set(compositeKey, {
            name: subType,
            status: "running",
            startedAt: Date.now(),
            messages: [],
            toolCalls: [],
            description: desc,
            invocation,
          });
          return next;
        });
        setActivityLog((prev) => [
          ...prev,
          {
            id: `delegate-${compositeKey}-${Date.now()}`,
            timestamp: Date.now(),
            type: "delegation",
            label: `Delegating to ${agentLabel}`,
            detail: desc.substring(0, 120),
            agent: subType,
            subagentKey: compositeKey,
            status: "running",
          },
        ]);
        break;
      }

      case "subagent_end": {
        const subType = (event.subagentType as string) || "general-purpose";
        const timedOut = !!(event as Record<string, unknown>).timedOut;
        setSubagents((prev) => {
          const next = new Map(prev);
          const key = findActiveSubagentKey(next, subType);
          if (key) {
            const existing = next.get(key);
            if (existing) {
              next.set(key, {
                ...existing,
                status: timedOut ? "error" : "complete",
                slow: false,
              });
            }
          }
          return next;
        });
        const endingKey = activeSubagentKeyRef.current;
        setActivityLog((prev) =>
          prev.map((a) =>
            a.type === "delegation" && a.subagentKey === endingKey && a.status === "running"
              ? { ...a, status: timedOut ? ("error" as const) : ("complete" as const) }
              : a
          )
        );
        agentToKeyMapRef.current.delete(subType);
        activeSubagentKeyRef.current = null;
        break;
      }

      case "subagent_slow": {
        const subType = (event.subagentType as string) || "general-purpose";
        setSubagents((prev) => {
          const next = new Map(prev);
          const key = findActiveSubagentKey(next, subType);
          if (key) {
            const existing = next.get(key);
            if (existing) {
              next.set(key, {
                ...existing,
                slow: true,
              });
            }
          }
          return next;
        });
        break;
      }

      case "reasoning": {
        const rc = (event.content as string) || "";
        if (rc) {
          reasoningRef.current += rc;
          setReasoningContent(reasoningRef.current);

          const agent = (event.agent as string) || null;
          const currentSubagentKey = (agent && agentToKeyMapRef.current.get(agent)) || activeSubagentKeyRef.current || undefined;
          const now = Date.now();
          const entries = reasoningEntriesRef.current;
          const last = entries.length > 0 ? entries[entries.length - 1] : null;
          const shouldCoalesce = last && !last.isSeparator && last.agent === agent && last.subagentKey === currentSubagentKey && (now - last.timestamp) < 2000;

          if (shouldCoalesce && last) {
            const updated = [...entries];
            updated[updated.length - 1] = { ...last, content: last.content + rc, timestamp: now };
            reasoningEntriesRef.current = updated;
          } else {
            reasoningEntriesRef.current = [
              ...entries,
              { id: `reason-${now}-${Math.random().toString(36).slice(2, 6)}`, agent, subagentKey: currentSubagentKey, content: rc, timestamp: now },
            ];
          }
          setReasoningEntries(reasoningEntriesRef.current);
        }
        break;
      }

      case "tool_start": {
        const toolName = event.toolName as string;
        const toolCallId = event.toolCallId as string;
        const agent = event.agent as string | undefined;
        const toolArgs = event.args as Record<string, unknown> | string | undefined;
        const currentSubagentKey = (agent && agentToKeyMapRef.current.get(agent)) || activeSubagentKeyRef.current || undefined;

        if (toolCallId) {
          activeToolCallsRef.current.set(toolCallId, toolName);
        }

        if (toolName === "task") break;

        const displayLabel = getToolDisplayName(toolName, undefined, toolArgs);
        const agentLabel = agent ? ` (${agent.replace(/_/g, " ")})` : "";
        const entryId = toolCallId || `tool-${Date.now()}`;
        setActivityLog((prev) => {
          if (prev.some((a) => a.id === entryId)) return prev;
          return [
            ...prev,
            {
              id: entryId,
              timestamp: Date.now(),
              type: "tool",
              label: `${displayLabel}${agentLabel}`,
              agent,
              subagentKey: currentSubagentKey,
              status: "running",
            },
          ];
        });

        if (!toolName.startsWith("execute_") && toolName !== "execute_sql") break;

        setToolProgress((prev) => [
          ...prev,
          {
            id: toolCallId || `tool-${Date.now()}`,
            type: "sql",
            status: "executing" as const,
            toolName,
            agent,
            subagentKey: currentSubagentKey,
            timestamp: Date.now(),
          },
        ]);
        break;
      }

      case "tool_end": {
        const toolCallId = event.toolCallId as string;
        const content = event.content as string;

        if (toolCallId) {
          activeToolCallsRef.current.delete(toolCallId);
        }

        let rowCount: number | undefined;
        let hasError = false;
        try {
          const parsed = JSON.parse(content || "{}");
          rowCount = parsed.rowCount;
          hasError = !!parsed.error;
        } catch { /* ignore */ }

        setActivityLog((prev) =>
          prev.map((a) => {
            if (a.id !== toolCallId) return a;
            const updatedLabel = rowCount != null ? `${a.label} · ${rowCount} row${rowCount !== 1 ? "s" : ""}` : a.label;
            return {
              ...a,
              label: updatedLabel,
              status: hasError ? ("error" as const) : ("complete" as const),
              detail: hasError ? "failed" : undefined,
            };
          })
        );

        setToolProgress((prev) => {
          const idx = prev.findIndex(
            (t) => t.id === toolCallId && t.status === "executing"
          );
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = {
              ...updated[idx],
              status: "complete",
              rowCount,
            };
            return updated;
          }
          return prev;
        });
        break;
      }

      case "todos_update": {
        const todos = event.todos as { content?: string; text?: string; status?: string }[];
        if (Array.isArray(todos)) {
          const steps = todos.map((t) => ({
            text: (t as any).content || t.text || "",
            status:
              t.status === "completed"
                ? ("complete" as const)
                : t.status === "in_progress"
                  ? ("in_progress" as const)
                  : ("pending" as const),
          }));
          setResearchPlan(steps);
          setActivityLog((prev) => [
            ...prev,
            {
              id: `plan-${Date.now()}`,
              timestamp: Date.now(),
              type: "plan",
              label: `Investigation plan updated (${steps.length} steps)`,
            },
          ]);
        }
        break;
      }

      case "update": {
        const data = event.data as Record<string, unknown> | undefined;
        if (data && typeof data === "object") {
          const nd = data as Record<string, unknown>;
          if (nd.todos && Array.isArray(nd.todos)) {
            const todos = nd.todos as { content?: string; text?: string; status?: string }[];
            setResearchPlan(
              todos.map((t) => ({
                text: (t as any).content || t.text || "",
                status:
                  t.status === "completed"
                    ? ("complete" as const)
                    : t.status === "in_progress"
                      ? ("in_progress" as const)
                      : ("pending" as const),
              }))
            );
          }
        }
        break;
      }

      case "skills_loaded": {
        const systemSkills = (event.systemSkills as string[]) || [];
        const userSkills = (event.userSkills as string[]) || [];
        setLoadedSkills({ systemSkills, userSkills });
        const totalCount = systemSkills.length + userSkills.length;
        if (totalCount > 0) {
          const parts: string[] = [];
          if (systemSkills.length > 0) parts.push(`${systemSkills.length} system`);
          if (userSkills.length > 0) parts.push(`${userSkills.length} user`);
          setActivityLog((prev) => [
            ...prev,
            {
              id: `skills-loaded-${Date.now()}`,
              timestamp: Date.now(),
              type: "info" as const,
              label: `${parts.join(" + ")} skills loaded`,
              detail: userSkills.length > 0 ? userSkills.join(", ") : undefined,
            },
          ]);
        }
        break;
      }

      case "custom_event": {
        const data = event.data as Record<string, unknown>;
        if (data && data.type === "skill_saved") {
          const skillName = (data.name as string) || "unknown";
          const action = (data.action as string) || "saved";
          setSavedSkills((prev) => [...prev, skillName]);
          setActivityLog((prev) => [
            ...prev,
            {
              id: `skill-saved-${Date.now()}`,
              timestamp: Date.now(),
              type: "info" as const,
              label: `Skill ${action}: ${skillName}`,
            },
          ]);
          queryClient.invalidateQueries({ queryKey: ["/api/deep-agent/skills/user"] });
        }
        if (data && data.type === "sql_progress") {
          if (data.status === "executing") {
            setToolProgress((prev) => {
              const now = Date.now();
              const recentExecuting = prev.some(
                (t) => t.status === "executing" && now - t.timestamp < 3000
              );
              if (recentExecuting) return prev;
              return [
                ...prev,
                {
                  id: `sql-${now}`,
                  type: "sql",
                  status: "executing" as const,
                  query: data.query as string,
                  timestamp: now,
                },
              ];
            });
          } else {
            setToolProgress((prev) => {
              const last = prev.findLast((t) => t.status === "executing");
              if (last) {
                return prev.map((t) =>
                  t === last
                    ? {
                        ...t,
                        status: (data.status as "complete" | "error") || "complete",
                        rowCount: data.rowCount as number,
                        error: data.error as string,
                      }
                    : t
                );
              }
              return prev;
            });
          }
        }
        break;
      }

      case "clarification": {
        const clData = event as Record<string, unknown>;
        setClarification({
          question: (clData.question as string) || "The agent needs more information.",
          options: (clData.options as string[]) || [],
          allowFreeText: (clData.allowFreeText as boolean) ?? true,
          allowSkip: (clData.allowSkip as boolean) ?? true,
        });
        setIsStreaming(false);
        break;
      }

      case "response": {
        const responseData = event.data as DeepResponse;
        const isPartial = event.partial as boolean | undefined;
        if (responseData) {
          const msgId = streamMsgIdRef.current || `deep-${Date.now()}`;
          setStreamingContent("");
          streamingContentRef.current = "";
          setHasCompletedAnalysis(true);
          setCheckpointOffer(null);
          setMessages((prev) => [
            ...prev,
            {
              id: msgId,
              role: "assistant",
              content: responseData.summary || "",
              blocks: responseData.blocks,
              confidence: responseData.confidence,
              followUpQuestions: responseData.followUpQuestions,
              partial: isPartial || false,
              timestamp: new Date(),
            },
          ]);
        }
        break;
      }

      case "text_fallback": {
        const content = (event.content as string) || "Analysis complete.";
        const msgId = streamMsgIdRef.current || `deep-${Date.now()}`;
        setStreamingContent("");
        streamingContentRef.current = "";
        setHasCompletedAnalysis(true);
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: "assistant",
            content,
            timestamp: new Date(),
          },
        ]);
        break;
      }

      case "stream_end":
        setIsStreaming(false);
        setStreamingContent("");
        streamingContentRef.current = "";
        setCheckpointOffer(null);
        queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
        break;

      case "checkpoint_offer": {
        setCheckpointOffer({
          elapsed: (event.elapsed as number) || 0,
          completedSubagents: (event.completedSubagents as string[]) || [],
          pendingSubagents: (event.pendingSubagents as string[]) || [],
        });
        break;
      }

      case "timeout":
        setIsStreaming(false);
        setCheckpointOffer(null);
        setError("Investigation timed out. Results may be incomplete.");
        break;

      case "error":
        setError((event.error as string) || "Stream error");
        setIsStreaming(false);
        setCheckpointOffer(null);
        break;

      case "heartbeat": {
        const elapsed = event.elapsed as number;
        const agent = (event.agent as string) || "supervisor";
        setActivityLog((prev) => {
          const lastHeartbeat = prev.findLast((a) => a.type === "info" && a.label.startsWith("Still working"));
          if (lastHeartbeat) {
            return prev.map((a) =>
              a === lastHeartbeat
                ? { ...a, label: `Still working · ${Math.round(elapsed / 1000)}s elapsed`, detail: agent.replace(/_/g, " "), timestamp: Date.now() }
                : a
            );
          }
          return [
            ...prev,
            {
              id: `heartbeat-${Date.now()}`,
              timestamp: Date.now(),
              type: "info" as const,
              label: `Still working · ${Math.round(elapsed / 1000)}s elapsed`,
              detail: agent.replace(/_/g, " "),
            },
          ];
        });
        break;
      }

      case "ping":
        break;

      default:
        break;
    }
  }, []);

  const sendMessage = useCallback(
    async (overrideText?: string) => {
      const text = overrideText || inputValue.trim();
      if (!text) return;

      if (!overrideText) setInputValue("");
      setClarification(null);

      const userMsg: DeepMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: text,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      streamMsgIdRef.current = `assistant-${Date.now()}`;

      let currentThreadId = threadId;
      if (!currentThreadId) {
        try {
          const res = await fetch("/api/deep-agent/threads", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-user-id": getUserId(),
            },
            body: JSON.stringify({ title: text.substring(0, 80) }),
          });
          const data = await res.json();
          currentThreadId = data.threadId;
          setThreadId(currentThreadId);
        } catch {
          setError("Failed to create thread");
          return;
        }
      }

      cleanupWs();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/deep-agent/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            message: text,
            threadId: currentThreadId,
            userId: getUserId(),
            userContext: {
              selectedDay: selectedDay || undefined,
              selectedStation: selectedStation || undefined,
              selectedType: selectedType || undefined,
              selectedHour: selectedHour ?? undefined,
              currentPage: pathname || undefined,
              language: navigator.language || "en",
            },
          })
        );
      };

      ws.onmessage = (evt) => {
        try {
          const event = JSON.parse(evt.data);
          processStreamEvent(event);
        } catch (err) {
          console.warn("Failed to parse deep agent WS message:", err);
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return; // stale WS — ignore
        setError("Connection error. Please try again.");
        setIsStreaming(false);
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return; // stale WS — ignore
        setIsStreaming(false);
      };
    },
    [inputValue, threadId, selectedDay, selectedStation, selectedType, selectedHour, pathname, cleanupWs, processStreamEvent]
  );

  const respondToClarification = useCallback(
    (response: string) => {
      setClarification(null);
      sendMessage(response);
    },
    [sendMessage]
  );

  const skipClarification = useCallback(() => {
    setClarification(null);
  }, []);

  const sendContinue = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "continue" }));
      setCheckpointOffer(null);
    }
  }, []);

  const sendSynthesizePartial = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "synthesize_partial" }));
      setCheckpointOffer(null);
    }
  }, []);

  const loadPrecomputedResult = useCallback(
    async (scorecardId: string, question: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/deep-agent/scorecards/precomputed/${encodeURIComponent(scorecardId)}`);
        if (!res.ok) return false;
        const data = await res.json();
        if (!data.precomputed) return false;

        const { response } = data.precomputed;
        if (!response) return false;

        const claimRes = await fetch(`/api/deep-agent/scorecards/precomputed/${encodeURIComponent(scorecardId)}/claim`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-user-id": getUserId() },
        });
        if (!claimRes.ok) return false;
        const claimData = await claimRes.json();
        const claimedThreadId = claimData.threadId;

        const userMsg: DeepMessage = {
          id: `user-${Date.now()}`,
          role: "user",
          content: question,
          timestamp: new Date(),
        };
        const assistantMsg: DeepMessage = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: response.summary || "",
          blocks: response.blocks,
          confidence: response.confidence,
          followUpQuestions: response.followUpQuestions,
          timestamp: new Date(),
        };

        setMessages([userMsg, assistantMsg]);
        setThreadId(claimedThreadId);
        setHasCompletedAnalysis(true);
        setError(null);
        queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
        return true;
      } catch (err) {
        console.warn("[deep-agent] Failed to load precomputed result:", err);
        return false;
      }
    },
    []
  );

  return (
    <DeepAgentContext.Provider
      value={{
        messages,
        inputValue,
        setInputValue,
        isStreaming,
        error,
        threadId,
        subagents,
        toolProgress,
        researchPlan,
        streamingContent,
        clarification,
        activityLog,
        reasoningContent,
        reasoningEntries,
        hasCompletedAnalysis,
        checkpointOffer,
        loadedSkills,
        savedSkills,
        sendMessage,
        createThread,
        handleNewChat,
        loadThread,
        respondToClarification,
        skipClarification,
        sendContinue,
        sendSynthesizePartial,
        loadPrecomputedResult,
      }}
    >
      {children}
    </DeepAgentContext.Provider>
  );
}

function findActiveSubagentKey(map: Map<string, SubagentState>, subType: string): string | null {
  let latestKey: string | null = null;
  let latestInvocation = 0;
  for (const [key, state] of map) {
    if (state.name === subType && state.invocation > latestInvocation) {
      latestKey = key;
      latestInvocation = state.invocation;
    }
  }
  return latestKey;
}
