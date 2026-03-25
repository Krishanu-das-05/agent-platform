import { cn } from "@/lib/utils";
import { FileQuestion, Calendar, Filter, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

type EmptyStateVariant = "no-data" | "no-results" | "date-range" | "filter";

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title?: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

const VARIANTS = {
  "no-data": {
    icon: FileQuestion,
    defaultTitle: "No data available",
    defaultDescription: "There's no data to display at the moment.",
  },
  "no-results": {
    icon: SearchX,
    defaultTitle: "No results found",
    defaultDescription: "Try adjusting your search or filter criteria.",
  },
  "date-range": {
    icon: Calendar,
    defaultTitle: "No data in selected range",
    defaultDescription: "Try selecting a different date range.",
  },
  filter: {
    icon: Filter,
    defaultTitle: "No matching data",
    defaultDescription: "Try changing your filter settings.",
  },
};

export function EmptyState({
  variant = "no-data",
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  const config = VARIANTS[variant];
  const Icon = config.icon;

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center py-16 px-4 text-center",
        className
      )}
      data-testid="empty-state"
    >
      <Icon className="h-16 w-16 text-muted-foreground/40 mb-4" />
      <h3 className="text-lg font-medium mb-2">
        {title || config.defaultTitle}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-6">
        {description || config.defaultDescription}
      </p>
      {action && (
        <Button variant="outline" onClick={action.onClick} data-testid="button-empty-action">
          {action.label}
        </Button>
      )}
    </div>
  );
}
