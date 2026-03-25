import { useQuery } from "@tanstack/react-query";
import { useVariance } from "@/lib/variance-context";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function ShiftFilter() {
  const { dayA, dayB, filters, toggleShift } = useVariance();

  const { data: availableShifts = [] } = useQuery<number[]>({
    queryKey: ["/api/available-shifts", dayA, dayB],
    enabled: !!(dayA && dayB),
  });

  const shiftLabels: Record<number, string> = {
    1: "S1",
    2: "S2",
    3: "S3",
  };

  if (availableShifts.length === 0) return null;

  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted-foreground mr-1">Shift:</span>
      {availableShifts.map((shift) => {
        const isActive = filters.shifts.length === 0 || filters.shifts.includes(shift);
        const isExplicitlySelected = filters.shifts.includes(shift);
        
        return (
          <Badge
            key={shift}
            data-testid={`badge-shift-${shift}`}
            variant={isExplicitlySelected ? "default" : "outline"}
            className={cn(
              "cursor-pointer text-xs px-2 py-0.5",
              !isActive && "opacity-40"
            )}
            onClick={() => toggleShift(shift)}
          >
            {shiftLabels[shift] || `S${shift}`}
          </Badge>
        );
      })}
      {filters.shifts.length > 0 && (
        <Badge
          data-testid="button-clear-shifts"
          variant="secondary"
          className="cursor-pointer text-xs px-1.5 py-0.5"
          onClick={() => {
            filters.shifts.forEach((s) => toggleShift(s));
          }}
        >
          Clear
        </Badge>
      )}
    </div>
  );
}
