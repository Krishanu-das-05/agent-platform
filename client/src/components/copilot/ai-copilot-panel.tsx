import { useRef, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useVariance } from "@/lib/variance-context";
import { useCopilot } from "@/lib/copilot-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  X,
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
import { useLocation } from "wouter";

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

export function AICopilotPanel() {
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
    isPanelOpen,
    setIsPanelOpen,
    renderMode,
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
    if (isPanelOpen && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [isPanelOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent, progressSteps]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (renderMode !== "panel") return null;

  const panelContent = (
    <>
      <div
        className={cn(
          "fixed top-0 right-0 h-full w-[450px] bg-card border-l border-border z-[60] flex flex-col",
          "transform transition-transform duration-300 ease-out",
          isPanelOpen ? "translate-x-0" : "translate-x-full"
        )}
        data-testid="ai-copilot-panel"
      >
        <div className="flex items-center justify-between px-4 py-2 border-b bg-card">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-gradient-to-br from-violet-500/20 to-blue-500/20">
              <Sparkles className="h-4 w-4 text-violet-400" />
            </div>
            <div>
              <h2 className="font-semibold text-sm">{t('copilot.investigationEngine')}</h2>
              <p className="text-[10px] text-muted-foreground">{t('copilot.rootCauseAnalysis')}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {analysisMode === "quick" && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleNewChat}
                data-testid="button-new-chat"
                title={t('copilot.newConversation')}
              >
                <MessageCircle className="h-4 w-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsPanelOpen(false)}
              data-testid="button-close-copilot"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1 px-4 py-1.5 border-b bg-card" data-testid="analysis-mode-toggle">
          <button
            onClick={() => handleModeChange("quick")}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
              analysisMode === "quick" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
            data-testid="mode-quick"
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
            data-testid="mode-deep"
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
          <div className="px-4 py-2 border-b bg-muted/30">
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

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 && !isStreaming ? (
            <div className="flex flex-col h-full px-4">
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
                        data-testid={`issue-card-${idx}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <Icon className={cn("h-4 w-4 mt-0.5 shrink-0", severityTextColors[issue.severity])} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-xs font-medium truncate">{issue.title}</span>
                            </div>
                            <div className="flex items-baseline gap-2 mb-1">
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
              )}

              {!issuesLoading && (
                <div className="space-y-2">
                  <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                    {proactiveIssues.length > 0 ? t('copilot.orAskAnything') : t('copilot.tryAsking')}
                  </p>
                  {suggestionChips.map((chip) => (
                    <button
                      key={chip.label}
                      onClick={() => handleSend(chip.label)}
                      className="w-full flex items-center gap-2 p-2.5 rounded-md border border-border/50 bg-muted/30 hover-elevate transition-colors text-left"
                      data-testid={`suggestion-${chip.label.slice(0, 20)}`}
                    >
                      <chip.icon className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-xs">{chip.label}</span>
                    </button>
                  ))}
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
                        ? "max-w-[85%] bg-primary text-primary-foreground"
                        : message.blocks && message.blocks.length > 0
                          ? "w-full bg-muted"
                          : "max-w-[85%] bg-muted"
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
                  <div className="max-w-[85%] rounded-md px-4 py-3 bg-muted/50 border border-border/50">
                    <div className="space-y-2">
                      {progressSteps.map((step, idx) => {
                        const Icon = getProgressIcon(step.step);
                        const isLatest = idx === progressSteps.length - 1;
                        return (
                          <div key={step.step} className="flex items-center gap-2" data-testid={`progress-${step.step}`}>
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
                  <div className="max-w-[85%] rounded-md px-4 py-2.5 bg-muted">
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
                  <div className="max-w-[85%] rounded-md px-4 py-2.5 bg-destructive/10 border border-destructive/20">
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

        <div className="p-4 border-t bg-card">
          <div className="flex items-center gap-2">
            <Input
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('copilot.inputPlaceholder')}
              className="flex-1 text-sm"
              disabled={isStreaming}
              data-testid="input-copilot-message"
            />
            <Button
              onClick={() => handleSend()}
              disabled={!inputValue.trim() || isStreaming}
              size="icon"
              data-testid="button-send-message"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground text-center mt-2">
            {t('copilot.aiPoweredAnalysis')}
          </p>
        </div>
        </>
        )}
      </div>

      {isPanelOpen && (
        <div
          className="fixed inset-0 z-[55]"
          style={{ right: "450px" }}
          onClick={() => setIsPanelOpen(false)}
          data-testid="copilot-backdrop"
        />
      )}
    </>
  );

  return createPortal(panelContent, document.body);
}

export function AICopilotTrigger({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      className="relative group"
      data-testid="button-ai-copilot"
    >
      <Sparkles className="h-4 w-4 text-violet-400 group-hover:text-violet-300 transition-colors" />
      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
      <span className="sr-only">{t('copilot.openAssistant')}</span>
    </Button>
  );
}
