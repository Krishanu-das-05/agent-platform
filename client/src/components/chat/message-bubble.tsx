import { cn } from "@/lib/utils";
import { Bot, User, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeepBlockRenderer } from "@/components/deep-agent/deep-block-renderer";
import type { AgentMessage } from "@/hooks/use-agent-runtime";
import type { DeepResponseBlock } from "@shared/schema";

interface MessageBubbleProps {
  message: AgentMessage;
  onPinBlock?: (block: DeepResponseBlock, index: number) => void;
}

export function MessageBubble({ message, onPinBlock }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div
      className={cn(
        "flex gap-3 py-4",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
          <Bot className="h-4 w-4 text-primary" />
        </div>
      )}

      <div
        className={cn(
          "max-w-[85%] space-y-3",
          isUser ? "items-end" : "items-start"
        )}
      >
        <div
          className={cn(
            "rounded-xl px-4 py-2.5 text-sm leading-relaxed",
            isUser
              ? "bg-primary text-primary-foreground"
              : "bg-muted/60 text-foreground"
          )}
        >
          {message.content}
        </div>

        {message.blocks && message.blocks.length > 0 && (
          <div className="space-y-2">
            {message.blocks.map((block, idx) => (
              <div key={idx} className="relative group">
                <div className="rounded-lg border border-border bg-card p-3 overflow-hidden">
                  <DeepBlockRenderer
                    blocks={[block]}
                  />
                </div>
                {onPinBlock && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="absolute top-2 right-2 h-7 opacity-0 group-hover:opacity-100 transition-opacity gap-1"
                    onClick={() => onPinBlock(block, idx)}
                  >
                    <Pin className="h-3 w-3" />
                    Pin
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {!isUser && message.confidence !== undefined && (
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <span>
              Confidence: {(message.confidence * 100).toFixed(0)}%
            </span>
            {message.iterations !== undefined && (
              <span>• {message.iterations} iterations</span>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center shrink-0 mt-0.5">
          <User className="h-4 w-4 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
