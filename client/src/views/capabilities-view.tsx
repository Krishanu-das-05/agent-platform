import { useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Blocks, Workflow, Bot, Plug, Layers, Clock, CheckCircle2, XCircle, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface CapabilityTelemetry {
  executionCount: number;
  avgLatencyMs: number;
  successCount: number;
  failureCount: number;
  lastExecutedAt: string | null;
  lastError: string | null;
}

interface Capability {
  id: string;
  name: string;
  description: string;
  category: "tool" | "workflow" | "agent" | "connector" | "composite";
  tags: string[];
  execution: { type: string; target: string };
  metadata: {
    domain?: string;
    riskLevel?: string;
    avgExecutionMs?: number;
    reliabilityScore?: number;
  };
  telemetry: CapabilityTelemetry;
  registeredAt: string;
}

type CategoryFilter = "all" | Capability["category"];

const CATEGORY_CONFIG: Record<string, { icon: typeof Blocks; color: string; label: string }> = {
  tool: { icon: Blocks, color: "text-blue-500", label: "Tools" },
  workflow: { icon: Workflow, color: "text-purple-500", label: "Workflows" },
  agent: { icon: Bot, color: "text-green-500", label: "Agents" },
  connector: { icon: Plug, color: "text-orange-500", label: "Connectors" },
  composite: { icon: Layers, color: "text-pink-500", label: "Composite" },
};

export function CapabilitiesView() {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: capabilities = [], isLoading } = useQuery<Capability[]>({
    queryKey: ["/api/capabilities", searchQuery],
    queryFn: async () => {
      const url = searchQuery
        ? `/api/capabilities/search?q=${encodeURIComponent(searchQuery)}&limit=50`
        : "/api/capabilities";
      const res = await fetch(url);
      if (!res.ok) return [];
      return res.json();
    },
    refetchInterval: 30000,
  });

  const filtered = categoryFilter === "all"
    ? capabilities
    : capabilities.filter((c) => c.category === categoryFilter);

  const selected = selectedId ? capabilities.find((c) => c.id === selectedId) : null;

  const grouped = filtered.reduce<Record<string, Capability[]>>((acc, c) => {
    (acc[c.category] ??= []).push(c);
    return acc;
  }, {});

  const handleSearch = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  }, []);

  return (
    <div className="flex h-full">
      {/* List panel */}
      <div className="flex-1 flex flex-col border-r border-border overflow-hidden">
        {/* Header */}
        <div className="shrink-0 border-b border-border px-6 py-4">
          <h1 className="text-lg font-semibold">Capabilities</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Platform operational capability map — {capabilities.length} registered
          </p>
        </div>

        {/* Search + filters */}
        <div className="shrink-0 px-4 py-3 border-b border-border space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearch}
              placeholder="Search capabilities semantically..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-border bg-muted/30 placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
          </div>
          <div className="flex gap-1 flex-wrap">
            <FilterPill active={categoryFilter === "all"} onClick={() => setCategoryFilter("all")}>All</FilterPill>
            {Object.entries(CATEGORY_CONFIG).map(([key, cfg]) => (
              <FilterPill key={key} active={categoryFilter === key} onClick={() => setCategoryFilter(key as CategoryFilter)}>
                <cfg.icon className={cn("h-3 w-3 mr-1", cfg.color)} />
                {cfg.label}
              </FilterPill>
            ))}
          </div>
        </div>

        {/* Capability list */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {isLoading ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading capabilities...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No capabilities found</p>
          ) : (
            Object.entries(grouped).map(([category, items]) => (
              <div key={category} className="mb-4">
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1.5 px-1">
                  {CATEGORY_CONFIG[category]?.label || category} ({items.length})
                </h3>
                <div className="space-y-1">
                  {items.map((cap) => (
                    <CapabilityRow
                      key={cap.id}
                      capability={cap}
                      selected={selectedId === cap.id}
                      onClick={() => setSelectedId(cap.id === selectedId ? null : cap.id)}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Detail panel */}
      {selected && (
        <div className="w-[380px] shrink-0 overflow-y-auto p-5 space-y-5">
          <CapabilityDetail capability={selected} />
        </div>
      )}
    </div>
  );
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors",
        active
          ? "bg-primary/10 text-primary border border-primary/20"
          : "bg-muted/50 text-muted-foreground border border-transparent hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}

function CapabilityRow({ capability, selected, onClick }: { capability: Capability; selected: boolean; onClick: () => void }) {
  const cfg = CATEGORY_CONFIG[capability.category] || CATEGORY_CONFIG.tool;
  const Icon = cfg.icon;
  const reliability = capability.metadata.reliabilityScore != null
    ? Math.round(capability.metadata.reliabilityScore * 100)
    : null;

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-start gap-3",
        selected
          ? "border-primary/30 bg-primary/5"
          : "border-transparent hover:bg-muted/50"
      )}
    >
      <Icon className={cn("h-4 w-4 mt-0.5 shrink-0", cfg.color)} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium truncate">{capability.name}</span>
          {reliability !== null && (
            <span className={cn(
              "text-[10px] font-medium",
              reliability >= 90 ? "text-green-500" : reliability >= 70 ? "text-amber-500" : "text-red-500"
            )}>
              {reliability}%
            </span>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">{capability.description}</p>
        <div className="flex items-center gap-2 mt-1">
          {capability.telemetry.executionCount > 0 && (
            <span className="text-[10px] text-muted-foreground">
              {capability.telemetry.executionCount} runs
            </span>
          )}
          {capability.metadata.avgExecutionMs != null && (
            <span className="text-[10px] text-muted-foreground">
              ~{capability.metadata.avgExecutionMs}ms
            </span>
          )}
        </div>
      </div>
      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 mt-1 shrink-0" />
    </button>
  );
}

function CapabilityDetail({ capability }: { capability: Capability }) {
  const cfg = CATEGORY_CONFIG[capability.category] || CATEGORY_CONFIG.tool;
  const Icon = cfg.icon;
  const t = capability.telemetry;
  const successRate = t.executionCount > 0
    ? Math.round((t.successCount / t.executionCount) * 100)
    : null;

  return (
    <>
      <div className="flex items-start gap-3">
        <div className={cn("p-2 rounded-lg bg-muted/50")}>
          <Icon className={cn("h-5 w-5", cfg.color)} />
        </div>
        <div>
          <h2 className="text-base font-semibold">{capability.name}</h2>
          <span className={cn("text-[10px] uppercase tracking-wider font-medium", cfg.color)}>
            {capability.category}
          </span>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">{capability.description}</p>

      {/* Tags */}
      <div className="flex flex-wrap gap-1.5">
        {capability.tags.map((tag) => (
          <span key={tag} className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
            {tag}
          </span>
        ))}
      </div>

      {/* Execution target */}
      <div className="bg-muted/30 rounded-lg p-3 space-y-1.5">
        <h4 className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Execution</h4>
        <div className="text-xs">
          <span className="text-muted-foreground">Type: </span>
          <span className="font-mono">{capability.execution.type}</span>
        </div>
        <div className="text-xs">
          <span className="text-muted-foreground">Target: </span>
          <span className="font-mono text-[11px]">{capability.execution.target}</span>
        </div>
        {capability.metadata.domain && (
          <div className="text-xs">
            <span className="text-muted-foreground">Domain: </span>
            <span>{capability.metadata.domain}</span>
          </div>
        )}
        {capability.metadata.riskLevel && (
          <div className="text-xs">
            <span className="text-muted-foreground">Risk: </span>
            <span className={cn(
              "font-medium",
              capability.metadata.riskLevel === "low" ? "text-green-500"
                : capability.metadata.riskLevel === "medium" ? "text-amber-500"
                : "text-red-500"
            )}>
              {capability.metadata.riskLevel}
            </span>
          </div>
        )}
      </div>

      {/* Telemetry */}
      <div className="bg-muted/30 rounded-lg p-3 space-y-2">
        <h4 className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Telemetry</h4>
        <div className="grid grid-cols-2 gap-2">
          <TelemetryStat label="Executions" value={t.executionCount.toString()} />
          <TelemetryStat label="Avg Latency" value={t.avgLatencyMs > 0 ? `${t.avgLatencyMs}ms` : "—"} />
          <TelemetryStat
            label="Success Rate"
            value={successRate !== null ? `${successRate}%` : "—"}
            color={successRate !== null ? (successRate >= 90 ? "text-green-500" : successRate >= 70 ? "text-amber-500" : "text-red-500") : undefined}
          />
          <TelemetryStat label="Failures" value={t.failureCount.toString()} color={t.failureCount > 0 ? "text-red-500" : undefined} />
        </div>
        {t.lastExecutedAt && (
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground pt-1">
            <Clock className="h-3 w-3" />
            Last: {new Date(t.lastExecutedAt).toLocaleString()}
          </div>
        )}
        {t.lastError && (
          <div className="flex items-start gap-1.5 text-[10px] text-red-500 pt-1">
            <XCircle className="h-3 w-3 mt-0.5 shrink-0" />
            <span className="break-all">{t.lastError}</span>
          </div>
        )}
      </div>

      {/* Schemas */}
      {capability.metadata.avgExecutionMs != null && (
        <div className="text-[10px] text-muted-foreground">
          Registered: {new Date(capability.registeredAt).toLocaleDateString()}
        </div>
      )}
    </>
  );
}

function TelemetryStat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <div className={cn("text-sm font-semibold", color)}>{value}</div>
      <div className="text-[10px] text-muted-foreground">{label}</div>
    </div>
  );
}
