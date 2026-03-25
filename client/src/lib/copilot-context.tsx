import { createContext, useContext, useState, useRef, useCallback, useEffect, useMemo, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useVariance } from "@/lib/variance-context";
import type { ResponseBlock } from "@shared/schema";
import type { Message, ProgressStep, ProactiveIssue } from "@/lib/copilot-utils";
import { getUserId } from "@/lib/copilot-utils";

type RenderMode = "inline" | "panel";

interface AvailableModel {
  key: string;
  label: string;
  description: string;
  isDefault?: boolean;
}

interface CopilotContextType {
  messages: Message[];
  inputValue: string;
  setInputValue: (v: string) => void;
  isStreaming: boolean;
  streamingContent: string;
  progressSteps: ProgressStep[];
  threadId: string | null;
  error: string | null;
  proactiveIssues: ProactiveIssue[];
  issuesLoading: boolean;
  issuesFetched: boolean;
  isPanelOpen: boolean;
  setIsPanelOpen: (open: boolean) => void;
  renderMode: RenderMode;
  setRenderMode: (mode: RenderMode) => void;
  modelPreset: string;
  setModelPreset: (preset: string) => void;
  availableModels: AvailableModel[];
  handleSend: (overrideMessage?: string) => Promise<void>;
  handleNewChat: () => void;
  handleUIAction: (action: import("@shared/schema").UIAction) => void;
}

const CopilotContext = createContext<CopilotContextType | null>(null);

export function useCopilot() {
  const ctx = useContext(CopilotContext);
  if (!ctx) throw new Error("useCopilot must be used within CopilotProvider");
  return ctx;
}

export function CopilotProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const {
    selectedDay, selectedStation, selectedType, selectedHour,
    includePlanned, includeAbnehmer, includeZubringer,
    setSelectedDay, setSelectedStation, setSelectedType, setSelectedHour,
    pendingCopilotMessage, setPendingCopilotMessage,
  } = useVariance();

  const [pathname, navigate] = useLocation();
  const pathnameRef = useRef(pathname);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [progressSteps, setProgressSteps] = useState<ProgressStep[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proactiveIssues, setProactiveIssues] = useState<ProactiveIssue[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesFetched, setIssuesFetched] = useState(false);
  const issuesFetchedAt = useRef<number>(0);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [renderMode, setRenderMode] = useState<RenderMode>("inline");
  const [modelPreset, setModelPresetState] = useState<string>(() => {
    try { return localStorage.getItem("factorymind_model_preset") || "standard"; } catch { return "standard"; }
  });
  const [availableModels, setAvailableModels] = useState<AvailableModel[]>([
    { key: "standard", label: "GPT-4.1", description: "Reliable and fast", isDefault: true },
  ]);

  const setModelPreset = useCallback((preset: string) => {
    setModelPresetState(preset);
    try { localStorage.setItem("factorymind_model_preset", preset); } catch {}
  }, []);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    fetch("/api/copilot/models")
      .then(res => res.json())
      .then(data => {
        if (data.models && Array.isArray(data.models)) {
          const models = data.models.map((m: { key: string; label: string; description: string; isDefault?: boolean }) => ({
            key: m.key,
            label: m.label,
            description: m.description,
            isDefault: m.isDefault,
          }));
          setAvailableModels(models);
          const validKeys = new Set(models.map((m: AvailableModel) => m.key));
          setModelPresetState(prev => {
            if (!validKeys.has(prev)) {
              const serverDefault = data.default || "standard";
              try { localStorage.setItem("factorymind_model_preset", serverDefault); } catch {}
              return serverDefault;
            }
            return prev;
          });
        }
      })
      .catch(() => {});
  }, []);

  const createThread = useCallback(async (): Promise<string> => {
    const userId = getUserId();
    const res = await fetch("/api/copilot/threads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-Id": userId,
      },
    });
    const data = await res.json();
    setThreadId(data.threadId);
    return data.threadId;
  }, []);

  const handleSend = useCallback(async (overrideMessage?: string) => {
    const messageText = overrideMessage || inputValue.trim();
    if (!messageText || isStreaming) return;

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setError(null);
    setInputValue("");

    const userMessage: Message = {
      id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: "user",
      content: messageText,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, userMessage]);
    setIsStreaming(true);
    setStreamingContent("");
    setProgressSteps([]);

    let assistantMessageAdded = false;

    try {
      let currentThreadId = threadId;
      if (!currentThreadId) {
        currentThreadId = await createThread();
      }

      const userId = getUserId();

      const currentPathname = pathnameRef.current;
      const currentPage = currentPathname === "/" ? "calendar" : currentPathname.replace("/", "");
      const userContext = {
        selectedDay,
        selectedStation,
        selectedType,
        selectedHour,
        includePlanned,
        includeAbnehmer,
        includeZubringer,
        currentPage,
      };

      const parseBlocks = (content: string): { text: string; blocks?: ResponseBlock[] } => {
        try {
          const trimmed = content.trim();
          if (trimmed.startsWith("{") && trimmed.includes('"blocks"')) {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0 &&
                parsed.blocks.every((b: { type: string }) => b && typeof b.type === "string") &&
                Object.keys(parsed).length <= 2) {
              const textParts = parsed.blocks
                .filter((b: { type: string; content?: string }) => b.type === "text")
                .map((b: { type: string; content?: string }) => b.content || "");
              return { text: textParts.join("\n\n") || "Analysis complete.", blocks: parsed.blocks };
            }
          }
        } catch {}
        return { text: content };
      };

      const addAssistantMessage = (content: string, blocks?: ResponseBlock[]) => {
        if (assistantMessageAdded) return;
        assistantMessageAdded = true;
        setMessages(prev => [...prev, {
          id: `asst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant" as const,
          content,
          blocks,
          timestamp: new Date(),
        }]);
        setStreamingContent("");
        setProgressSteps([]);
      };

      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/copilot/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({
          threadId: currentThreadId,
          message: messageText,
          userContext,
          userId,
          modelPreset,
        }));
      };

      ws.onmessage = (event) => {
        try {
          const { type, data } = JSON.parse(event.data);

          switch (type) {
            case "progress":
              setProgressSteps(prev => {
                const existing = prev.findIndex(s => s.step === data.step);
                if (existing >= 0) {
                  const updated = [...prev];
                  updated[existing] = { ...data, timestamp: new Date() };
                  return updated;
                }
                return [...prev, { ...data, timestamp: new Date() }];
              });
              break;

            case "message": {
              let msgContent = data.content || "";
              let msgBlocks: ResponseBlock[] | undefined = data.blocks;
              if (!msgBlocks && msgContent) {
                const parsed = parseBlocks(msgContent);
                msgContent = parsed.text;
                msgBlocks = parsed.blocks;
              }
              addAssistantMessage(msgContent, msgBlocks);
              break;
            }

            case "error":
              setError(data.error || "An error occurred");
              break;

            case "done":
              break;
          }
        } catch {}
      };

      ws.onerror = () => {
        if (!assistantMessageAdded) {
          setError("Connection error. Please try again.");
        }
        setIsStreaming(false);
        setStreamingContent("");
        wsRef.current = null;
      };

      ws.onclose = () => {
        setIsStreaming(false);
        setStreamingContent("");
        wsRef.current = null;
      };
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "Failed to send message");
      }
      setIsStreaming(false);
      setStreamingContent("");
    }
  }, [inputValue, isStreaming, threadId, createThread, selectedDay, selectedStation, selectedType, selectedHour, includePlanned, includeAbnehmer, includeZubringer, modelPreset]);

  const handleNewChat = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setMessages([]);
    setThreadId(null);
    setError(null);
    setProgressSteps([]);
    setStreamingContent("");
    setIsStreaming(false);
    setProactiveIssues([]);
    setIssuesFetched(false);
  }, []);

  const handleUIAction = useCallback((action: import("@shared/schema").UIAction) => {
    const applyFilters = (filters: Partial<{ day: string; station: string; downtimeType: string; hour: number }>) => {
      if (filters.day) setSelectedDay(filters.day);
      if (filters.station) setSelectedStation(filters.station);
      if (filters.downtimeType) setSelectedType(filters.downtimeType);
      if (filters.hour !== undefined) setSelectedHour(filters.hour);
    };

    switch (action.type) {
      case "navigate":
        navigate(action.page === "calendar" ? "/" : `/${action.page}`);
        if (pathnameRef.current === "/" && action.page !== "calendar") {
          setIsPanelOpen(true);
        } else {
          setIsPanelOpen(false);
        }
        break;
      case "set_filters":
        applyFilters(action.filters);
        break;
      case "navigate_and_filter":
        applyFilters(action.filters);
        navigate(action.page === "calendar" ? "/" : `/${action.page}`);
        if (pathnameRef.current === "/" && action.page !== "calendar") {
          setIsPanelOpen(true);
        } else {
          setIsPanelOpen(false);
        }
        break;
      case "set_compare":
        navigate("/compare");
        setIsPanelOpen(true);
        break;
    }
  }, [navigate, setSelectedDay, setSelectedStation, setSelectedType, setSelectedHour]);

  useEffect(() => {
    if (!pendingCopilotMessage || isStreaming) return;
    const msg = pendingCopilotMessage;
    setPendingCopilotMessage(null);

    if (renderMode === "inline") {
      setTimeout(() => handleSend(msg), 200);
    } else {
      setIsPanelOpen(true);
      setTimeout(() => handleSend(msg), 400);
    }
  }, [pendingCopilotMessage, isStreaming, renderMode, handleSend, setPendingCopilotMessage]);

  const ISSUES_TTL_MS = 5 * 60 * 1000;

  useEffect(() => {
    if (!issuesFetched) return;
    const elapsed = Date.now() - issuesFetchedAt.current;
    const remaining = Math.max(0, ISSUES_TTL_MS - elapsed);
    const timer = setTimeout(() => {
      if (messages.length === 0) {
        setIssuesFetched(false);
      }
    }, remaining);
    return () => clearTimeout(timer);
  }, [issuesFetched, messages.length]);

  const langRef = useRef(i18n.language);
  useEffect(() => {
    if (langRef.current !== i18n.language) {
      langRef.current = i18n.language;
      if (messages.length === 0) {
        setIssuesFetched(false);
        issueFetchInFlightRef.current = false;
        setIssuesLoading(false);
      }
    }
  }, [i18n.language, messages.length]);

  const issuesAbortRef = useRef<AbortController | null>(null);
  const issueFetchInFlightRef = useRef(false);

  useEffect(() => {
    if (messages.length > 0 || issuesFetched || issueFetchInFlightRef.current) return;

    const isVisible = renderMode === "inline" || isPanelOpen;
    if (!isVisible) return;

    if (issuesAbortRef.current) {
      issuesAbortRef.current.abort();
    }
    const controller = new AbortController();
    issuesAbortRef.current = controller;

    issueFetchInFlightRef.current = true;
    setIssuesLoading(true);
    const params = new URLSearchParams();
    params.set("includePlanned", String(includePlanned ?? false));
    params.set("includeAbnehmer", String(includeAbnehmer ?? true));
    params.set("includeZubringer", String(includeZubringer ?? true));
    const lang = i18n.language?.startsWith("de") ? "de" : "en";
    params.set("lang", lang);

    fetch(`/api/copilot/issues?${params.toString()}`, { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (!controller.signal.aborted) {
          setProactiveIssues(data.issues || []);
          setIssuesFetched(true);
          issuesFetchedAt.current = Date.now();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setIssuesFetched(true);
          issuesFetchedAt.current = Date.now();
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          issueFetchInFlightRef.current = false;
          setIssuesLoading(false);
        }
      });

    return () => {
      controller.abort();
      issueFetchInFlightRef.current = false;
    };
  }, [messages.length, issuesFetched, isPanelOpen, renderMode, includePlanned, includeAbnehmer, includeZubringer, i18n.language]);

  const value = useMemo<CopilotContextType>(() => ({
    messages,
    inputValue,
    setInputValue,
    isStreaming,
    streamingContent,
    progressSteps,
    threadId,
    error,
    proactiveIssues,
    issuesLoading,
    issuesFetched,
    isPanelOpen,
    setIsPanelOpen,
    renderMode,
    setRenderMode,
    modelPreset,
    setModelPreset,
    availableModels,
    handleSend,
    handleNewChat,
    handleUIAction,
  }), [
    messages, inputValue, isStreaming, streamingContent, progressSteps,
    threadId, error, proactiveIssues, issuesLoading, issuesFetched,
    isPanelOpen, renderMode, modelPreset, setModelPreset, availableModels,
    handleSend, handleNewChat, handleUIAction,
  ]);

  return (
    <CopilotContext.Provider value={value}>
      {children}
    </CopilotContext.Provider>
  );
}
