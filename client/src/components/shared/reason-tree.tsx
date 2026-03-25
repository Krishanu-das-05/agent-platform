import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight, Layers } from "lucide-react";
import { useVariance, type MetricMode } from "@/lib/variance-context";
import type { ReasonTreeNode } from "@shared/schema";

export interface ReasonNode {
  id: string;
  name: string;
  cars: number;
  minutes: number;
  occurrences: number;
  children?: ReasonNode[];
}

interface ReasonTreeProps {
  data?: ReasonNode[];
  stationId?: string;
  onReasonSelect?: (reason: ReasonTreeNode) => void;
  selectedReasonId?: string;
  className?: string;
}

export function ReasonTree({
  data,
  stationId,
  onReasonSelect,
  selectedReasonId,
  className,
}: ReasonTreeProps) {
  const { dayA, dayB, metricMode, setMetricMode, filters } = useVariance();

  const queryParams = new URLSearchParams();
  if (dayA) queryParams.set("dayA", dayA);
  if (dayB) queryParams.set("dayB", dayB);
  if (filters.shifts.length > 0) queryParams.set("shifts", filters.shifts.join(","));
  if (stationId) queryParams.set("stations", stationId);
  
  const { data: apiData = [], isLoading } = useQuery<ReasonTreeNode[]>({
    queryKey: ["/api/reason-tree", dayA, dayB, filters.shifts.join(","), stationId],
    queryFn: async () => {
      const res = await fetch(`/api/reason-tree?${queryParams.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch reason tree");
      return res.json();
    },
    enabled: !!(dayA && dayB) && !data,
  });

  const treeData = data || apiData;
  const hasComparisonData = !data && apiData.length > 0;
  
  if (isLoading && !data) {
    return (
      <Card className={cn("p-4", className)} data-testid="reason-tree">
        <div className="text-sm text-muted-foreground">Loading reason tree...</div>
      </Card>
    );
  }

  if (treeData.length === 0) {
    return (
      <Card className={cn("p-4", className)} data-testid="reason-tree">
        <div className="text-sm text-muted-foreground">No downtime data available.</div>
      </Card>
    );
  }

  return (
    <Card className={cn("p-4", className)} data-testid="reason-tree">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium flex items-center gap-2">
          <Layers className="h-4 w-4 text-muted-foreground" />
          Reason Tree Explorer
        </h3>

        <div className="flex items-center gap-3">
          {hasComparisonData && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="w-3 h-2 bg-blue-500 rounded" /> Day A
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-2 bg-slate-400 rounded" /> Day B
              </span>
            </div>
          )}
          <div className="flex items-center gap-1 p-0.5 bg-muted rounded-md">
            <MetricButton
              active={metricMode === "cars"}
              onClick={() => setMetricMode("cars")}
              label="Cars Lost"
            />
            <MetricButton
              active={metricMode === "minutes"}
              onClick={() => setMetricMode("minutes")}
              label="Minutes"
            />
            <MetricButton
              active={metricMode === "occurrences"}
              onClick={() => setMetricMode("occurrences")}
              label="Count"
            />
          </div>
        </div>
      </div>

      <div className="space-y-1 max-h-[400px] overflow-y-auto">
        {hasComparisonData ? (
          apiData.map((node) => (
            <ComparisonTreeNode
              key={node.id}
              node={node}
              depth={0}
              metricMode={metricMode}
              onSelect={onReasonSelect}
              selectedId={selectedReasonId}
            />
          ))
        ) : (
          data?.map((node) => (
            <LegacyTreeNode
              key={node.id}
              node={node}
              depth={0}
              totalValue={data.reduce((sum, n) => sum + n.cars, 0)}
              metricMode={metricMode}
              onSelect={onReasonSelect ? (n: ReasonNode) => onReasonSelect({
                id: n.id,
                name: n.name,
                level: 1,
                parentId: null,
                durationDayA: n.minutes,
                durationDayB: 0,
                delta: n.minutes,
                eventCount: n.occurrences,
              }) : undefined}
              selectedId={selectedReasonId}
            />
          ))
        )}
      </div>
    </Card>
  );
}

function MetricButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-2 py-1 text-[10px] rounded transition-colors",
        active ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground"
      )}
      data-testid={`button-metric-${label.toLowerCase().replace(" ", "-")}`}
    >
      {label}
    </button>
  );
}

interface ComparisonTreeNodeProps {
  node: ReasonTreeNode;
  depth: number;
  metricMode: MetricMode;
  onSelect?: (node: ReasonTreeNode) => void;
  selectedId?: string;
}

function ComparisonTreeNode({
  node,
  depth,
  metricMode,
  onSelect,
  selectedId,
}: ComparisonTreeNodeProps) {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.children && node.children.length > 0;
  const isSelected = node.id === selectedId;
  
  const maxDuration = Math.max(node.durationDayA, node.durationDayB, 1);
  const dayAWidth = (node.durationDayA / maxDuration) * 100;
  const dayBWidth = (node.durationDayB / maxDuration) * 100;
  
  const deltaColor = node.delta > 0 
    ? "text-red-600 dark:text-red-400" 
    : node.delta < 0 
      ? "text-green-600 dark:text-green-400" 
      : "text-muted-foreground";

  const handleClick = () => {
    if (hasChildren) {
      setExpanded(!expanded);
    }
    onSelect?.(node);
  };

  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-2 py-1.5 px-2 rounded cursor-pointer hover-elevate transition-all",
          isSelected && "bg-primary/10 ring-1 ring-primary/30"
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
        data-testid={`tree-node-${node.id}`}
      >
        {hasChildren ? (
          expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          )
        ) : (
          <div className="w-3.5 shrink-0" />
        )}

        <span className={cn("text-sm flex-1 min-w-0 truncate", depth === 0 && "font-medium")}>
          {node.name}
        </span>

        <div className="flex items-center gap-3 shrink-0 min-w-[220px]">
          <div className="flex flex-col gap-0.5 w-28">
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground w-5">A:</span>
              <div className="flex-1 h-1.5 bg-muted rounded overflow-hidden">
                <div
                  className="h-full bg-blue-500 dark:bg-blue-400"
                  style={{ width: `${dayAWidth}%` }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground w-10 text-right tabular-nums">
                {node.durationDayA}m
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground w-5">B:</span>
              <div className="flex-1 h-1.5 bg-muted rounded overflow-hidden">
                <div
                  className="h-full bg-slate-400 dark:bg-slate-500"
                  style={{ width: `${dayBWidth}%` }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground w-10 text-right tabular-nums">
                {node.durationDayB}m
              </span>
            </div>
          </div>
          
          <span className={cn("text-xs font-semibold w-12 text-right tabular-nums", deltaColor)}>
            {node.delta > 0 ? "+" : ""}{node.delta}m
          </span>
          
          <span className="text-[10px] text-muted-foreground w-10 text-right tabular-nums">
            {node.eventCount} evt
          </span>
        </div>
      </div>

      {hasChildren && expanded && (
        <div>
          {node.children!.map((child) => (
            <ComparisonTreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              metricMode={metricMode}
              onSelect={onSelect}
              selectedId={selectedId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface LegacyTreeNodeProps {
  node: ReasonNode;
  depth: number;
  totalValue: number;
  metricMode: MetricMode;
  onSelect?: (node: ReasonNode) => void;
  selectedId?: string;
}

function LegacyTreeNode({
  node,
  depth,
  totalValue,
  metricMode,
  onSelect,
  selectedId,
}: LegacyTreeNodeProps) {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.children && node.children.length > 0;
  const isSelected = node.id === selectedId;

  const getValue = () => {
    switch (metricMode) {
      case "minutes":
        return node.minutes;
      case "occurrences":
        return node.occurrences;
      default:
        return node.cars;
    }
  };

  const getUnit = () => {
    switch (metricMode) {
      case "minutes":
        return "min";
      case "occurrences":
        return "";
      default:
        return "cars";
    }
  };

  const value = getValue();
  const percentage = totalValue > 0 ? (node.cars / totalValue) * 100 : 0;

  const handleClick = () => {
    if (hasChildren) {
      setExpanded(!expanded);
    }
    onSelect?.(node);
  };

  const getBarColor = () => {
    if (depth === 0) {
      if (node.name.toLowerCase().includes("availability")) return "bg-red-500";
      if (node.name.toLowerCase().includes("performance")) return "bg-amber-500";
      if (node.name.toLowerCase().includes("quality")) return "bg-purple-500";
      return "bg-gray-400";
    }
    return "bg-primary/60";
  };

  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-2 py-1.5 px-2 rounded cursor-pointer hover-elevate transition-all",
          isSelected && "bg-primary/10 ring-1 ring-primary/30"
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
        data-testid={`tree-node-${node.id}`}
      >
        {hasChildren ? (
          expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          )
        ) : (
          <div className="w-3.5 shrink-0" />
        )}

        <span className={cn("text-sm flex-1 min-w-0 truncate", depth === 0 && "font-medium")}>
          {node.name}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
            <div
              className={cn("h-full rounded-full transition-all", getBarColor())}
              style={{ width: `${Math.min(percentage, 100)}%` }}
            />
          </div>
          <span className="text-xs tabular-nums font-medium w-16 text-right">
            {value.toLocaleString()} {getUnit()}
          </span>
        </div>
      </div>

      {hasChildren && expanded && (
        <div>
          {node.children!.map((child) => (
            <LegacyTreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              totalValue={totalValue}
              metricMode={metricMode}
              onSelect={onSelect}
              selectedId={selectedId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
