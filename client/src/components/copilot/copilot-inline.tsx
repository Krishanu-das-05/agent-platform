import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { useVariance } from "@/lib/variance-context";
import { useCopilot } from "@/lib/copilot-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sparkles,
  Send,
  Calendar,
  MapPin,
  Tag,
  Clock,
  MessageCircle,
  Loader2,
  Brain,
  CheckCircle2,
  AlertCircle,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { BlockRenderer } from "@/components/copilot/block-renderer";
import {
  renderMarkdown,
  generateSuggestions,
  getProgressIcon,
  getIssueIcon,
  severityColors,
  severityTextColors,
} from "@/lib/copilot-utils";
import { DeepAgentPanel } from "@/components/deep-agent/deep-agent-panel";

type AnalysisMode = "quick" | "deep";

export function CopilotInline() {
  const {
    messages,
    inputValue,
    setInputValue,
    isStreaming,
    streamingContent,
    progressSteps,
    error,
    proactiveIssues,
    issuesLoading,
    handleSend,
    handleNewChat,
    handleUIAction,
  } = useCopilot();

  const { t } = useTranslation();
  const { selectedDay, selectedStation, selectedType, selectedHour } = useVariance();
  const [pathname] = useLocation();

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>(() => {
    return (localStorage.getItem("factorymind-analysis-mode") as AnalysisMode) || "quick";
  });

  const handleModeChange = (mode: AnalysisMode) => {
    setAnalysisMode(mode);
    localStorage.setItem("factorymind-analysis-mode", mode);
  };

  const hasContext = selectedDay || selectedStation || selectedType || selectedHour;
  const suggestionChips = generateSuggestions({ selectedDay, selectedStation, selectedType, selectedHour, pathname }, t);

  useEffect(() => {
    if (inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent, progressSteps]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col h-full bg-card" data-testid="copilot-inline">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-card shrink-0">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-gradient-to-br from-violet-500/20 to-blue-500/20">
            <Sparkles className="h-4 w-4 text-violet-400" />
          </div>
          <div>
            <h2 className="font-semibold text-sm">{t('copilot.investigationEngine')}</h2>
            <p className="text-[10px] text-muted-foreground">{t('copilot.rootCauseAnalysis')}</p>
          </div>
        </div>
        {analysisMode === "quick" && (
          <Button
            variant="ghost"
            size="icon"
            onClick={handleNewChat}
            data-testid="button-inline-new-chat"
            title={t('copilot.newConversation')}
          >
            <MessageCircle className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex items-center gap-1 px-4 py-1.5 border-b bg-card" data-testid="inline-analysis-mode-toggle">
        <button
          onClick={() => handleModeChange("quick")}
          className={cn(
            "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
            analysisMode === "quick" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
          )}
          data-testid="inline-mode-quick"
        >
          <Zap className="h-3 w-3" />
          Quick
        </button>
        <button
          onClick={() => handleModeChange("deep")}
          className={cn(
            "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
            analysisMode === "deep" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
          )}
          data-testid="inline-mode-deep"
        >
          <Brain className="h-3 w-3" />
          Deep
        </button>
      </div>

      {analysisMode === "deep" ? (
        <DeepAgentPanel />
      ) : (
      <>
      {hasContext && (
        <div className="px-4 py-2 border-b bg-muted/30 shrink-0">
          <p className="text-[10px] text-muted-foreground mb-1.5">{t('copilot.currentContext')}</p>
          <div className="flex flex-wrap gap-1.5">
            {selectedDay && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 text-[10px]">
                <Calendar className="h-2.5 w-2.5" />
                {selectedDay}
              </span>
            )}
            {selectedStation && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/10 text-green-400 text-[10px]">
                <MapPin className="h-2.5 w-2.5" />
                {selectedStation}
              </span>
            )}
            {selectedType && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 text-[10px]">
                <Tag className="h-2.5 w-2.5" />
                {selectedType}
              </span>
            )}
            {selectedHour !== null && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 text-[10px]">
                <Clock className="h-2.5 w-2.5" />
                {selectedHour}:00
              </span>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hidden">
        {messages.length === 0 && !isStreaming ? (
          <div className="flex flex-col h-full">
            <div className="flex flex-col items-center text-center pt-4 pb-3">
              <div className="p-3 rounded-full bg-gradient-to-br from-violet-500/10 to-blue-500/10 mb-3">
                <Brain className="h-6 w-6 text-violet-400/60" />
              </div>
              <h3 className="font-medium text-sm mb-0.5">{t('copilot.investigationEngine')}</h3>
              <p className="text-[11px] text-muted-foreground">
                {t('copilot.aiPoweredAnalysis')}
              </p>
            </div>

            {issuesLoading && (
              <div className="flex flex-col items-center gap-2 py-6">
                <Loader2 className="h-5 w-5 text-violet-400 animate-spin" />
                <p className="text-xs text-muted-foreground">{t('copilot.scanningData')}</p>
              </div>
            )}

            {!issuesLoading && proactiveIssues.length > 0 && (
              <div className="space-y-2 mb-4">
                <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">{t('copilot.detectedIssues')}</p>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                  {proactiveIssues.map((issue, idx) => {
                    const Icon = getIssueIcon(issue.icon);
                    return (
                      <button
                        key={idx}
                        onClick={() => handleSend(issue.suggestedQuestion)}
                        className={cn(
                          "w-full text-left rounded-md border p-3 transition-colors hover-elevate",
                          severityColors[issue.severity] || severityColors.medium
                        )}
                        data-testid={`inline-issue-card-${idx}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <Icon className={cn("h-4 w-4 mt-0.5 shrink-0", severityTextColors[issue.severity])} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-xs font-medium truncate">{issue.title}</span>
                            </div>
                            <div className="flex items-baseline gap-2 mb-1 flex-wrap">
                              <span className={cn("text-base font-bold", severityTextColors[issue.severity])}>{issue.metric}</span>
                              <span className="text-[10px] text-muted-foreground">{issue.metricLabel}</span>
                              <span className="text-[10px] text-muted-foreground/70">{issue.deviation}</span>
                            </div>
                            <p className="text-[11px] text-muted-foreground leading-snug">{issue.description}</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!issuesLoading && (
              <div className="space-y-2">
                <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                  {proactiveIssues.length > 0 ? t('copilot.orAskAnything') : t('copilot.tryAsking')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestionChips.map((chip) => (
                    <button
                      key={chip.label}
                      onClick={() => handleSend(chip.label)}
                      className="flex items-center gap-2 px-3 py-2 rounded-md border border-border/50 bg-muted/30 hover-elevate transition-colors text-left"
                      data-testid={`inline-suggestion-${chip.label.slice(0, 20)}`}
                    >
                      <chip.icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="text-xs">{chip.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex",
                  message.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "rounded-md px-4 py-2.5",
                    message.role === "user"
                      ? "max-w-[640px] bg-primary text-primary-foreground"
                      : message.blocks && message.blocks.length > 0
                        ? "max-w-[640px] w-full bg-muted"
                        : "max-w-[640px] bg-muted"
                  )}
                  data-testid={`message-${message.role}-${message.id}`}
                >
                  {message.role === "assistant" ? (
                    message.blocks && message.blocks.length > 0 ? (
                      <BlockRenderer blocks={message.blocks} onAction={handleUIAction} />
                    ) : (
                      renderMarkdown(message.content)
                    )
                  ) : (
                    <p className="text-sm leading-relaxed">{message.content}</p>
                  )}
                  <p className={cn(
                    "text-[10px] mt-1",
                    message.role === "user" ? "text-primary-foreground/60" : "text-muted-foreground"
                  )}>
                    {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            ))}

            {isStreaming && progressSteps.length > 0 && (
              <div className="flex justify-start">
                <div className="max-w-[640px] rounded-md px-4 py-3 bg-muted/50 border border-border/50">
                  <div className="space-y-2">
                    {progressSteps.map((step, idx) => {
                      const Icon = getProgressIcon(step.step);
                      const isLatest = idx === progressSteps.length - 1;
                      return (
                        <div key={step.step} className="flex items-center gap-2" data-testid={`inline-progress-${step.step}`}>
                          {isLatest ? (
                            <Loader2 className="h-3 w-3 text-violet-400 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3 text-green-400" />
                          )}
                          <span className={cn(
                            "text-xs",
                            isLatest ? "text-foreground" : "text-muted-foreground"
                          )}>
                            {step.message}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {streamingContent && (
              <div className="flex justify-start">
                <div className="max-w-[640px] rounded-md px-4 py-2.5 bg-muted">
                  {renderMarkdown(streamingContent)}
                </div>
              </div>
            )}

            {isStreaming && progressSteps.length === 0 && !streamingContent && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-md px-4 py-3">
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="flex justify-start">
                <div className="max-w-[640px] rounded-md px-4 py-2.5 bg-destructive/10 border border-destructive/20">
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
      </div>

      <div className="p-4 border-t bg-card shrink-0">
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('copilot.inputPlaceholder')}
            className="flex-1 text-sm"
            disabled={isStreaming}
            data-testid="input-inline-copilot-message"
          />
          <Button
            onClick={() => handleSend()}
            disabled={!inputValue.trim() || isStreaming}
            size="icon"
            data-testid="button-inline-send-message"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
