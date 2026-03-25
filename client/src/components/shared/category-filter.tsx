import { useQuery } from "@tanstack/react-query";
import { useVariance } from "@/lib/variance-context";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS: Record<string, string> = {
  "Technik": "bg-red-500/20 text-red-700 dark:text-red-400 border-red-500/30",
  "Organisation": "bg-orange-500/20 text-orange-700 dark:text-orange-400 border-orange-500/30",
  "Kleinausfall": "bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/30",
  "StillstandGesteuert": "bg-blue-500/20 text-blue-700 dark:text-blue-400 border-blue-500/30",
};

const CATEGORY_LABELS: Record<string, string> = {
  "Technik": "Technical",
  "Organisation": "Organization",
  "Kleinausfall": "Minor Stop",
  "StillstandGesteuert": "Planned Stop",
};

export function CategoryFilter() {
  const { filters, toggleDowntimeType } = useVariance();

  const { data: downtimeTypes = [] } = useQuery<string[]>({
    queryKey: ["/api/downtime-types"],
  });

  if (downtimeTypes.length === 0) return null;

  return (
    <div className="flex items-center gap-1 flex-wrap">
      <span className="text-xs text-muted-foreground mr-1">Type:</span>
      {downtimeTypes.map((type) => {
        const isActive = filters.downtimeTypes.length === 0 || filters.downtimeTypes.includes(type);
        const isExplicitlySelected = filters.downtimeTypes.includes(type);
        const colorClass = CATEGORY_COLORS[type] || "bg-muted text-muted-foreground";
        
        return (
          <Badge
            key={type}
            data-testid={`badge-category-${type}`}
            variant="outline"
            className={cn(
              "cursor-pointer text-xs px-2 py-0.5 border",
              isExplicitlySelected && colorClass,
              !isExplicitlySelected && !isActive && "opacity-40",
              isExplicitlySelected && "border-2"
            )}
            onClick={() => toggleDowntimeType(type)}
          >
            {CATEGORY_LABELS[type] || type}
          </Badge>
        );
      })}
      {filters.downtimeTypes.length > 0 && (
        <Badge
          data-testid="button-clear-categories"
          variant="secondary"
          className="cursor-pointer text-xs px-1.5 py-0.5"
          onClick={() => {
            filters.downtimeTypes.forEach((t) => toggleDowntimeType(t));
          }}
        >
          Clear
        </Badge>
      )}
    </div>
  );
}
