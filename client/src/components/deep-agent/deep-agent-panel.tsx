import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useDeepAgent } from "@/lib/deep-agent-context";
import { useVariance } from "@/lib/variance-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Send, Loader2, AlertCircle, Brain, Calendar, MapPin, Tag, Clock,
  MessageCircle, BookOpen, ChevronDown, ChevronRight, ArrowDown, CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DeepBlockRenderer } from "./deep-block-renderer";
import { ClarificationCard } from "./clarification-card";
import { InvestigationTimeline } from "./investigation-timeline";
import { SkillsPanel } from "./skills-panel";
import { CheckpointOfferBanner, PartialResultsBadge } from "./checkpoint-offer-banner";

const CONFIDENCE_STYLES = {
  high: "bg-green-500/10 text-green-400 border-green-400/30",
  medium: "bg-amber-500/10 text-amber-400 border-amber-400/30",
  low: "bg-red-500/10 text-red-400 border-red-400/30",
};

export function DeepAgentPanel() {
  const {
    messages,
    inputValue,
    setInputValue,
    isStreaming,
    error,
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
    savedSkills,
    threadId,
    sendMessage,
    handleNewChat,
    respondToClarification,
    skipClarification,
    sendContinue,
    sendSynthesizePartial,
  } = useDeepAgent();

  const { selectedDay, selectedStation, selectedType, selectedHour } = useVariance();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showSkills, setShowSkills] = useState(false);
  const [analysisCollapsed, setAnalysisCollapsed] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [threadMetaFromServer, setThreadMetaFromServer] = useState<{ messageCount: number; turnCount: number } | null>(null);

  const hasContext = selectedDay || selectedStation || selectedType || selectedHour;
  const allSubagents = Array.from(subagents.values());

  const localThreadMeta = useMemo(() => {
    if (!threadId && messages.length === 0) return null;
    const turnCount = messages.filter(m => m.role === "user").length;
    const messageCount = messages.length;
    return { turnCount, messageCount };
  }, [messages, threadId]);

  const threadMeta = useMemo(() => {
    if (threadMetaFromServer && !isStreaming) {
      const local = localThreadMeta;
      if (local && (threadMetaFromServer.messageCount >= local.messageCount)) {
        return threadMetaFromServer;
      }
    }
    return localThreadMeta;
  }, [localThreadMeta, threadMetaFromServer, isStreaming]);
  const activeSubagents = allSubagents.filter((s) => s.status === "running" || s.status === "pending");
  const hasAnalysisContent = researchPlan.length > 0 || allSubagents.length > 0 || toolProgress.length > 0 || activityLog.length > 0 || reasoningContent;
  const showAnalysisBlock = isStreaming ? (hasAnalysisContent || streamingContent) : (hasCompletedAnalysis && hasAnalysisContent);

  const isNearBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }, []);

  const scrollToBottom = useCallback(() => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      if (isNearBottom()) {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      } else {
        setShowScrollButton(true);
      }
    }, 400);
  }, [isNearBottom]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isStreaming) {
      scrollToBottom();
    }
  }, [isStreaming, researchPlan, allSubagents.length, toolProgress.length, activityLog.length, reasoningContent, streamingContent, scrollToBottom]);

  const handleScroll = useCallback(() => {
    if (isNearBottom()) {
      setShowScrollButton(false);
    }
  }, [isNearBottom]);

  useEffect(() => {
    if (hasCompletedAnalysis && !isStreaming) {
      setAnalysisCollapsed(true);
    }
    if (isStreaming) {
      setAnalysisCollapsed(false);
    }
  }, [hasCompletedAnalysis, isStreaming]);

  useEffect(() => {
    if (!isStreaming && threadId) {
      const timer = setTimeout(() => {
        fetch(`/api/deep-agent/thread/${threadId}/state`)
          .then((r) => r.ok ? r.json() : null)
          .then((data) => {
            if (data) {
              const userMsgs = data.roleCounts?.user || 0;
              setThreadMetaFromServer({ messageCount: data.messageCount || 0, turnCount: userMsgs });
            }
          })
          .catch(() => {});
      }, 2000);
      return () => clearTimeout(timer);
    }
    if (!threadId) setThreadMetaFromServer(null);
  }, [isStreaming, threadId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleFollowUp = (question: string) => {
    sendMessage(question);
  };

  if (showSkills) {
    return <SkillsPanel onClose={() => setShowSkills(false)} />;
  }

  return (
    <div className="flex flex-col h-full" data-testid="deep-agent-panel">
      <div className="flex items-center justify-between px-4 py-2 border-b">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-violet-400" />
            <span className="text-xs font-semibold">Deep Analysis</span>
          </div>
          {threadMeta && threadId && (
            <span className="text-[9px] text-muted-foreground/50 ml-6 tabular-nums" data-testid="text-thread-meta">
              Turn {threadMeta.turnCount} · {threadMeta.messageCount} msgs · {threadId.slice(0, 8)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setShowSkills(true)} data-testid="button-deep-skills" className="h-7 w-7 relative">
            <BookOpen className="h-3.5 w-3.5" />
            {savedSkills.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-violet-500 text-[8px] text-white flex items-center justify-center font-bold">
                {savedSkills.length}
              </span>
            )}
          </Button>
          <Button variant="ghost" size="icon" onClick={handleNewChat} data-testid="button-deep-new-chat" className="h-7 w-7">
            <MessageCircle className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {hasContext && (
        <div className="px-4 py-1.5 border-b bg-muted/30">
          <div className="flex flex-wrap gap-1.5">
            {selectedDay && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-[10px]">
                <Calendar className="h-2.5 w-2.5" />{selectedDay}
              </span>
            )}
            {selectedStation && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-green-500/10 text-green-400 text-[10px]">
                <MapPin className="h-2.5 w-2.5" />{selectedStation}
              </span>
            )}
            {selectedType && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-500/10 text-orange-400 text-[10px]">
                <Tag className="h-2.5 w-2.5" />{selectedType}
              </span>
            )}
            {selectedHour !== null && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-400 text-[10px]">
                <Clock className="h-2.5 w-2.5" />{selectedHour}:00
              </span>
            )}
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3 relative"
        onScroll={handleScroll}
      >
        {messages.length === 0 && !isStreaming ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="p-3 rounded-full bg-gradient-to-br from-violet-500/10 to-blue-500/10 mb-3">
              <Brain className="h-6 w-6 text-violet-400/60" />
            </div>
            <h3 className="font-medium text-sm mb-1">Deep Analysis Mode</h3>
            <p className="text-[11px] text-muted-foreground leading-relaxed max-w-[280px]">
              Multi-agent investigation with KPI, downtime, and quality specialists.
              Ask complex questions requiring cross-domain analysis.
            </p>
            <div className="mt-4 space-y-1.5 w-full max-w-[300px]">
              {[
                "Why did production drop last Tuesday?",
                "Correlate downtime at station 324 with screw quality",
                "Show me the OEE trend for the past 2 weeks",
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md border border-border/50 bg-muted/30 hover:bg-muted/50 transition-colors text-left text-xs"
                  data-testid={`deep-suggestion-${q.slice(0, 20)}`}
                >
                  <Brain className="h-3 w-3 text-violet-400 shrink-0" />
                  <span>{q}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "rounded-md px-3 py-2.5",
                    message.role === "user"
                      ? "max-w-[85%] bg-primary text-primary-foreground"
                      : message.blocks && message.blocks.length > 0
                        ? "w-full bg-muted/50"
                        : "max-w-[85%] bg-muted"
                  )}
                  data-testid={`deep-message-${message.role}-${message.id}`}
                >
                  {message.role === "assistant" ? (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        {message.confidence && (
                          <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 mb-2", CONFIDENCE_STYLES[message.confidence])} data-testid={`confidence-${message.id}`}>
                            {message.confidence} confidence
                          </Badge>
                        )}
                        {message.partial && (
                          <div className="mb-2">
                            <PartialResultsBadge />
                          </div>
                        )}
                      </div>
                      {message.blocks && message.blocks.length > 0 ? (
                        <DeepBlockRenderer blocks={message.blocks} onFollowUp={handleFollowUp} />
                      ) : (
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
                      )}
                      {message.followUpQuestions && message.followUpQuestions.length > 0 && (
                        <div className="mt-3 space-y-1">
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">Follow-up</p>
                          {message.followUpQuestions.map((q, i) => (
                            <button
                              key={i}
                              onClick={() => handleFollowUp(q)}
                              className="w-full flex items-center gap-1.5 px-2 py-1 text-xs rounded border border-border/40 bg-muted/20 hover:bg-muted/40 transition-colors text-left"
                              data-testid={`deep-followup-${message.id}-${i}`}
                            >
                              <Brain className="h-2.5 w-2.5 text-violet-400 shrink-0" />
                              {q}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-sm leading-relaxed">{message.content}</p>
                  )}
                  <p className={cn("text-[10px] mt-1", message.role === "user" ? "text-primary-foreground/60" : "text-muted-foreground")}>
                    {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            ))}

            {showAnalysisBlock && (
              <div className={cn(
                "rounded-lg border overflow-hidden",
                isStreaming ? "border-violet-400/20 bg-violet-500/5" : "border-green-400/20 bg-green-500/5"
              )} data-testid="analysis-progress">
                <button
                  className="w-full flex items-center gap-2 px-3 py-2 text-left"
                  onClick={() => setAnalysisCollapsed(!analysisCollapsed)}
                  data-testid="analysis-progress-toggle"
                >
                  {analysisCollapsed ? (
                    <ChevronRight className={cn("h-3 w-3", isStreaming ? "text-violet-400" : "text-green-400")} />
                  ) : (
                    <ChevronDown className={cn("h-3 w-3", isStreaming ? "text-violet-400" : "text-green-400")} />
                  )}
                  {isStreaming ? (
                    <Loader2 className="h-3 w-3 text-violet-400 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 text-green-400" />
                  )}
                  <span className={cn("text-[11px] font-medium flex-1", isStreaming ? "text-violet-300" : "text-green-300")}>
                    {isStreaming ? "Analysis in Progress" : "Analysis Complete"}
                  </span>
                  {allSubagents.length > 0 && (
                    <span className="text-[10px] text-muted-foreground">
                      {activeSubagents.length > 0 ? `${activeSubagents.length} active` : `${allSubagents.length} agents`}
                    </span>
                  )}
                </button>

                {!analysisCollapsed && (
                  <div className="px-3 pb-3">
                    <InvestigationTimeline
                      researchPlan={researchPlan}
                      subagents={subagents}
                      activityLog={activityLog}
                      reasoningEntries={reasoningEntries}
                      toolProgress={toolProgress}
                      isStreaming={isStreaming}
                    />
                  </div>
                )}
              </div>
            )}

            {isStreaming && !showAnalysisBlock && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-md px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 text-violet-400 animate-spin" />
                    <span className="text-xs text-muted-foreground">Analyzing...</span>
                  </div>
                </div>
              </div>
            )}

            {clarification && (
              <ClarificationCard
                question={clarification.question}
                options={clarification.options}
                allowFreeText={clarification.allowFreeText}
                allowSkip={clarification.allowSkip}
                onSelect={respondToClarification}
                onSkip={skipClarification}
              />
            )}

            {error && (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-md px-3 py-2 bg-destructive/10 border border-destructive/20">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                    <p className="text-xs text-destructive">{error}</p>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </>
        )}

        {showScrollButton && (
          <button
            className="sticky bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-3 py-1.5 rounded-full bg-violet-500/90 text-white text-[11px] shadow-lg hover:bg-violet-500 transition-colors z-10"
            onClick={() => {
              messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
              setShowScrollButton(false);
            }}
            data-testid="button-scroll-to-bottom"
          >
            <ArrowDown className="h-3 w-3" />
            New activity
          </button>
        )}
      </div>

      {checkpointOffer && (
        <CheckpointOfferBanner
          offer={checkpointOffer}
          onContinue={sendContinue}
          onShowPartial={sendSynthesizePartial}
        />
      )}

      <div className="p-3 border-t bg-card">
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a complex analysis question..."
            className="flex-1 text-sm"
            disabled={isStreaming}
            data-testid="input-deep-message"
          />
          <Button
            onClick={() => sendMessage()}
            disabled={!inputValue.trim() || isStreaming}
            size="icon"
            data-testid="button-deep-send"
          >
            {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-[10px] text-muted-foreground text-center mt-1.5">
          Multi-agent deep analysis with cross-domain correlation
        </p>
      </div>
    </div>
  );
}
