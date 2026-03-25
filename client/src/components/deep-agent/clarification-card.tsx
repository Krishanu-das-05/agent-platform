import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { HelpCircle, Send, SkipForward } from "lucide-react";
import { cn } from "@/lib/utils";

interface ClarificationCardProps {
  question: string;
  options: string[];
  allowFreeText: boolean;
  allowSkip: boolean;
  onSelect: (response: string) => void;
  onSkip: () => void;
  disabled?: boolean;
}

export function ClarificationCard({ question, options, allowFreeText, allowSkip, onSelect, onSkip, disabled }: ClarificationCardProps) {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [freeText, setFreeText] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleOptionClick = (option: string) => {
    if (submitted || disabled) return;
    setSelectedOption(option);
    setSubmitted(true);
    onSelect(option);
  };

  const handleFreeTextSubmit = () => {
    if (!freeText.trim() || submitted || disabled) return;
    setSubmitted(true);
    onSelect(freeText.trim());
  };

  const handleSkip = () => {
    if (submitted || disabled) return;
    setSubmitted(true);
    onSkip();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleFreeTextSubmit();
    }
  };

  return (
    <Card
      className={cn("border-violet-400/30 bg-violet-500/5", submitted && "opacity-60")}
      data-testid="clarification-card"
    >
      <div className="p-3 space-y-3">
        <div className="flex items-start gap-2">
          <HelpCircle className="h-4 w-4 text-violet-400 shrink-0 mt-0.5" />
          <p className="text-sm font-medium leading-relaxed" data-testid="clarification-question">
            {question}
          </p>
        </div>

        {options.length > 0 && (
          <div className="space-y-1.5 pl-6">
            {options.map((option, i) => (
              <Button
                key={i}
                variant="outline"
                className={cn(
                  "w-full justify-start text-left text-xs",
                  selectedOption === option && "border-violet-400 bg-violet-500/10"
                )}
                onClick={() => handleOptionClick(option)}
                disabled={submitted || disabled}
                data-testid={`clarification-option-${i}`}
              >
                {option}
              </Button>
            ))}
          </div>
        )}

        {allowFreeText && !submitted && (
          <div className="flex items-center gap-2 pl-6">
            <Input
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a custom response..."
              className="flex-1 text-xs"
              disabled={submitted || disabled}
              data-testid="clarification-free-text"
            />
            <Button
              size="icon"
              onClick={handleFreeTextSubmit}
              disabled={!freeText.trim() || submitted || disabled}
              data-testid="clarification-submit-text"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {allowSkip && !submitted && (
          <div className="pl-6">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSkip}
              disabled={submitted || disabled}
              className="text-xs text-muted-foreground"
              data-testid="clarification-skip"
            >
              <SkipForward className="h-3 w-3 mr-1" />
              Skip
            </Button>
          </div>
        )}

        {submitted && (
          <p className="text-[10px] text-muted-foreground pl-6" data-testid="clarification-submitted">
            Response sent
          </p>
        )}
      </div>
    </Card>
  );
}
