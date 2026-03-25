import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarDays, ChevronDown } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import type { DateRange } from "@shared/schema";

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

const PRESETS = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 14 days", days: 14 },
  { label: "Last 30 days", days: 30 },
];

export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);

  const handlePreset = (days: number) => {
    const to = new Date(value.to);
    const from = new Date(value.to);
    from.setDate(from.getDate() - days);
    onChange({
      from: from.toISOString().split("T")[0],
      to: to.toISOString().split("T")[0],
    });
    setOpen(false);
  };

  const fromDate = new Date(value.from);
  const toDate = new Date(value.to);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "min-w-[240px] justify-start text-left font-normal gap-2"
          )}
          data-testid="button-date-range"
        >
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <span>
            {formatDate(value.from)} - {formatDate(value.to)}
          </span>
          <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <div className="flex">
          <div className="border-r p-3 space-y-1">
            <p className="text-xs font-medium text-muted-foreground mb-2 px-2">Quick Select</p>
            {PRESETS.map((preset) => (
              <Button
                key={preset.days}
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => handlePreset(preset.days)}
                data-testid={`button-preset-${preset.days}`}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="p-3">
            <Calendar
              mode="range"
              selected={{
                from: fromDate,
                to: toDate,
              }}
              onSelect={(range) => {
                if (range?.from && range?.to) {
                  onChange({
                    from: range.from.toISOString().split("T")[0],
                    to: range.to.toISOString().split("T")[0],
                  });
                }
              }}
              numberOfMonths={2}
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
