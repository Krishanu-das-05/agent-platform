import { useState, useEffect } from "react";
import { useCopilot } from "@/lib/copilot-context";
import { ChevronDown, Check, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface ModelSelectorProps {
  disabled?: boolean;
}

export function ModelSelector({ disabled }: ModelSelectorProps) {
  const { modelPreset, setModelPreset, availableModels, isStreaming } = useCopilot();
  const [open, setOpen] = useState(false);

  const current = availableModels.find(m => m.key === modelPreset);
  const currentLabel = current?.label || "GPT-4.1";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || isStreaming}
          className="h-7 px-2 gap-1 text-xs text-muted-foreground hover:text-foreground"
          data-testid="select-model"
        >
          <Sparkles className="h-3 w-3" />
          <span className="max-w-[80px] truncate">{currentLabel}</span>
          <ChevronDown className="h-3 w-3 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[240px] p-1" align="start" side="top">
        <div className="space-y-0.5">
          {availableModels.map((model) => (
            <button
              key={model.key}
              onClick={() => {
                setModelPreset(model.key);
                setOpen(false);
              }}
              className={cn(
                "w-full flex items-start gap-2 px-2 py-1.5 rounded-sm text-left transition-colors",
                model.key === modelPreset
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/50"
              )}
              data-testid={`model-option-${model.key}`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium">{model.label}</span>
                  {model.isDefault && (
                    <Badge variant="secondary" className="h-4 px-1 text-[9px] font-normal">
                      default
                    </Badge>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">
                  {model.description}
                </p>
              </div>
              {model.key === modelPreset && (
                <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-violet-400" />
              )}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
