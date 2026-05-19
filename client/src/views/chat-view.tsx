import { useState, useRef, useEffect, useCallback, type Dispatch, type SetStateAction } from "react";
import { Send, Square, Plus, RotateCw, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MessageBubble } from "@/components/chat/message-bubble";
import { AgentStatus } from "@/components/chat/agent-status";
import { ModeSelector, type ChatMode } from "@/components/chat/mode-selector";
import { useAgentRuntime, type AgentMessage } from "@/hooks/use-agent-runtime";
import type { DeepResponseBlock } from "@shared/schema";

interface ChatViewProps {
  onPinBlock?: (block: DeepResponseBlock) => void;
  messages: AgentMessage[];
  setMessages: Dispatch<SetStateAction<AgentMessage[]>>;
  threadId: string;
  historyIndicator?: string | null;
  chatMode: ChatMode;
  onChatModeChange: (mode: ChatMode) => void;
  activeWorkflowId: string | null;
  onWorkflowIdChange: (id: string | null) => void;
}

function persistMessage(threadId: string, role: string, content: string, blocks?: unknown) {
  try {
    fetch("/api/chat/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId, role, content, blocks: blocks ?? null }),
    }).catch(() => {});
  } catch {}
}

export function ChatView({ onPinBlock, messages, setMessages, threadId, historyIndicator, chatMode, onChatModeChange, activeWorkflowId, onWorkflowIdChange }: ChatViewProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastQueryRef = useRef<string>("");

  const { taskState, sendTask, cancelTask, clearMessages, approveAction, acceptCheckpoint } =
    useAgentRuntime({ externalMessages: messages, setExternalMessages: setMessages, threadId });

  const isRunning = taskState.status === "running" || taskState.status === "waiting_approval";

  const lastPersistedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, taskState]);

  useEffect(() => {
    if (messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.role === "assistant" && last.status === "complete" && last.id !== lastPersistedIdRef.current) {
      lastPersistedIdRef.current = last.id;
      persistMessage(threadId, "assistant", last.content, last.blocks);
    }
  }, [messages, threadId]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.message && !isRunning) {
        const text = detail.message as string;
        lastQueryRef.current = text;
        sendTask(text, "conversational_query", chatMode, activeWorkflowId);
        persistMessage(threadId, "user", text);
      }
    };
    window.addEventListener("platform:auto-send", handler);
    return () => window.removeEventListener("platform:auto-send", handler);
  }, [isRunning, sendTask, threadId, chatMode, activeWorkflowId]);

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const text = input.trim();
      if (!text || isRunning) return;
      lastQueryRef.current = text;
      setInput("");
      sendTask(text, "conversational_query", chatMode, activeWorkflowId);
      persistMessage(threadId, "user", text);
    },
    [input, isRunning, sendTask, threadId, chatMode, activeWorkflowId]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  const handleRetry = useCallback(() => {
    if (lastQueryRef.current && !isRunning) {
      sendTask(lastQueryRef.current);
    }
  }, [isRunning, sendTask]);

  const handleSuggestionClick = useCallback(
    (q: string) => {
      if (isRunning) return;
      lastQueryRef.current = q;
      sendTask(q);
    },
    [isRunning, sendTask]
  );

  const handlePinBlock = useCallback(
    (block: DeepResponseBlock, _index: number) => {
      onPinBlock?.(block);
    },
    [onPinBlock]
  );

  return (
    <div className="flex flex-col h-full">
      {/* Messages area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 md:px-8 lg:px-16 xl:px-32"
      >
        {messages.length === 0 ? (
          <EmptyState onSuggestionClick={handleSuggestionClick} />
        ) : (
          <div className="max-w-3xl mx-auto py-6 space-y-1">
            {historyIndicator && (
              <p className="text-center text-[11px] text-muted-foreground/60 pb-3">{historyIndicator}</p>
            )}
            {messages.map((msg) => (
              <div key={msg.id}>
                <MessageBubble
                  message={msg}
                  onPinBlock={msg.role === "assistant" ? handlePinBlock : undefined}
                />
                {/* Follow-up questions */}
                {msg.role === "assistant" && msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pl-10 pb-3">
                    {msg.followUpQuestions.map((q) => (
                      <button
                        key={q}
                        onClick={() => handleSuggestionClick(q)}
                        disabled={isRunning}
                        className="text-xs px-3 py-1.5 rounded-full border border-border bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {taskState.status === "error" && lastQueryRef.current && (
              <div className="flex justify-start pl-10 py-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={handleRetry}
                >
                  <RotateCw className="h-3 w-3" />
                  Retry
                </Button>
              </div>
            )}
          </div>
        )}

        {isRunning && (
          <div className="max-w-3xl mx-auto pb-4 space-y-3">
            <AgentStatus taskState={taskState} onAcceptCheckpoint={acceptCheckpoint} />

            {/* Inline approval buttons */}
            {taskState.status === "waiting_approval" && (
              <div className="flex gap-2 pl-10">
                <Button
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => approveAction("approve")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => approveAction("reject")}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="shrink-0 border-t border-border bg-background px-4 md:px-8 lg:px-16 xl:px-32 py-3">
        <div className="max-w-3xl mx-auto">
          <ModeSelector
            mode={chatMode}
            onModeChange={onChatModeChange}
            workflowId={activeWorkflowId}
            onWorkflowChange={onWorkflowIdChange}
          />
          <form onSubmit={handleSubmit} className="relative">
            <div className="flex items-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={clearMessages}
                title="New conversation"
              >
                <Plus className="h-4 w-4" />
              </Button>

              <div className="flex-1 relative">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about production data, downtime, quality..."
                  rows={1}
                  className={cn(
                    "w-full resize-none rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-sm",
                    "placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50",
                    "min-h-[40px] max-h-[120px]"
                  )}
                  style={{ height: "auto", overflow: "hidden" }}
                  onInput={(e) => {
                    const target = e.target as HTMLTextAreaElement;
                    target.style.height = "auto";
                    target.style.height = Math.min(target.scrollHeight, 120) + "px";
                  }}
                />
              </div>

              {isRunning ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={cancelTask}
                >
                  <Square className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={!input.trim()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </div>
          </form>
          <p className="text-[10px] text-muted-foreground text-center mt-2">
            Powered by Agent Platform Runtime
          </p>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onSuggestionClick }: { onSuggestionClick: (q: string) => void }) {
  const suggestions = [
    "What are the current system metrics?",
    "Show me unresolved alerts",
    "Which quality checks are failing?",
    "Investigate the recent error rate spike",
  ];

  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center max-w-lg space-y-6 py-16">
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold text-foreground">
            Agent Platform
          </h2>
          <p className="text-sm text-muted-foreground">
            Ask questions about production, downtime, quality, or screw data.
            The agent will investigate and return structured answers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {suggestions.map((q) => (
            <button
              key={q}
              onClick={() => onSuggestionClick(q)}
              className="text-left text-xs p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground"
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
