import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Loader2, Workflow, Sparkles, PenTool } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkflowCard, type WorkflowData } from "@/components/workflows/workflow-card";
import { WorkflowForm, type WorkflowDefinition } from "@/components/workflows/workflow-form";
import { WorkflowRunsList, type WorkflowRun } from "@/components/workflows/workflow-runs-list";
import { WorkflowCanvas, type CanvasWorkflowData } from "@/components/workflows/workflow-canvas";

interface CompileResult {
  definition: {
    name: string;
    description: string;
    trigger_type: 'threshold' | 'schedule' | 'manual';
    trigger_config: Record<string, unknown>;
    goal_template: string;
    notify_personas: string[];
    is_active: boolean;
  };
  warnings: string[];
  confidence: number;
}

function compiledToFormInitial(compiled: CompileResult["definition"]): {
  name: string;
  description: string;
  icon: string;
  definition: WorkflowDefinition;
} {
  const triggerTypeMap: Record<string, "metric_threshold" | "schedule" | "manual"> = {
    threshold: "metric_threshold",
    schedule: "schedule",
    manual: "manual",
  };

  const operatorMap: Record<string, "lt" | "gt" | "eq"> = {
    "<": "lt",
    "<=": "lt",
    ">": "gt",
    ">=": "gt",
    "==": "eq",
    "!=": "eq",
  };

  return {
    name: compiled.name,
    description: compiled.description,
    icon: "bot",
    definition: {
      trigger: {
        type: triggerTypeMap[compiled.trigger_type] || "manual",
        ...(compiled.trigger_type === "threshold" && {
          metric: (compiled.trigger_config.metric_name as string) || "oee",
          operator: operatorMap[compiled.trigger_config.operator as string] || "lt",
          threshold: compiled.trigger_config.threshold_value as number,
        }),
        ...(compiled.trigger_type === "schedule" && {
          schedule: compiled.trigger_config.cron_expression as string,
        }),
      },
      action: {
        type: "run_investigation" as const,
        objective: compiled.goal_template,
        agentId: "orchestrator",
        notifyPersonas: compiled.notify_personas,
      },
    },
  };
}

export function WorkflowsView() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [canvasMode, setCanvasMode] = useState<{ name: string; isActive: boolean; canvas: CanvasWorkflowData | null; workflowId?: string } | null>(null);
  const [compileText, setCompileText] = useState("");
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [compileWarnings, setCompileWarnings] = useState<string[]>([]);
  const [compileConfidence, setCompileConfidence] = useState<number | null>(null);
  const [formInitial, setFormInitial] = useState<{
    name: string;
    description: string;
    icon: string;
    definition: WorkflowDefinition;
  } | undefined>(undefined);

  const { data: workflows = [], isLoading } = useQuery<WorkflowData[]>({
    queryKey: ["/api/workflows"],
    queryFn: async () => {
      const res = await fetch("/api/workflows");
      if (!res.ok) throw new Error("Failed to fetch workflows");
      return res.json();
    },
  });

  const { data: selectedWorkflow } = useQuery<WorkflowData & { runs: WorkflowRun[] }>({
    queryKey: ["/api/workflows", selectedId],
    queryFn: async () => {
      const res = await fetch(`/api/workflows/${selectedId}`);
      if (!res.ok) throw new Error("Failed to fetch workflow");
      return res.json();
    },
    enabled: !!selectedId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; icon: string; definition: WorkflowDefinition }) => {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create workflow");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      setShowForm(false);
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/workflows/${id}/toggle`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to toggle");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/workflows"] }),
  });

  const runMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/workflows/${id}/run`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to run");
      return res.json();
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      queryClient.invalidateQueries({ queryKey: ["/api/workflows", id] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/workflows/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
      if (selectedId) setSelectedId(null);
    },
  });

  const compileMutation = useMutation({
    mutationFn: async (text: string) => {
      const res = await fetch("/api/workflows/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ naturalLanguage: text }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Compilation failed" }));
        throw new Error(err.error || "Compilation failed");
      }
      return res.json() as Promise<CompileResult>;
    },
    onSuccess: (result) => {
      setCompileError(null);
      setCompileWarnings(result.warnings);
      setCompileConfidence(result.confidence);
      setCompileResult(result);
      const initial = compiledToFormInitial(result.definition);
      setFormInitial(initial);
      setShowForm(true);
    },
    onError: (err: Error) => {
      setCompileError(err.message);
      setCompileWarnings([]);
      setCompileConfidence(null);
      setCompileResult(null);
    },
  });

  const handleCanvasSave = async (name: string, isActive: boolean, canvas: CanvasWorkflowData) => {
    const triggerNode = canvas.nodes.find((n) => n.data.nodeCategory === "trigger");
    const agentNode = canvas.nodes.find((n) => n.data.nodeCategory === "agent");

    const definition: WorkflowDefinition = {
      trigger: {
        type: triggerNode?.data.nodeSubtype === "schedule_trigger" ? "schedule"
          : triggerNode?.data.nodeSubtype === "threshold_trigger" ? "metric_threshold"
          : "manual",
        ...(triggerNode?.data.nodeSubtype === "schedule_trigger" && { schedule: triggerNode.data.config.cron as string }),
        ...(triggerNode?.data.nodeSubtype === "threshold_trigger" && {
          metric: triggerNode.data.config.metric as string,
          operator: (triggerNode.data.config.operator as string)?.includes("<") ? "lt" as const : "gt" as const,
          threshold: triggerNode.data.config.threshold as number,
        }),
      },
      action: {
        type: "run_investigation",
        objective: (agentNode?.data.config.goal as string) || name,
        agentId: agentNode?.data.nodeSubtype || "orchestrator",
      },
    };

    const body = { name, description: name, icon: "bot", definition, canvas };

    if (canvasMode?.workflowId) {
      await fetch(`/api/workflows/${canvasMode.workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } else {
      await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    queryClient.invalidateQueries({ queryKey: ["/api/workflows"] });
    setCanvasMode(null);
  };

  if (canvasMode) {
    return (
      <WorkflowCanvas
        workflowName={canvasMode.name}
        isActive={canvasMode.isActive}
        initialCanvas={canvasMode.canvas}
        onSave={handleCanvasSave}
        onBack={() => setCanvasMode(null)}
      />
    );
  }

  return (
    <div className="h-full flex">
      {/* Left panel: workflow list */}
      <div className="flex-1 flex flex-col border-r border-border">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="font-semibold text-lg">Workflows</h2>
            <p className="text-xs text-muted-foreground">
              Create automated triggers that run agent investigations
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setCanvasMode({ name: "New Workflow", isActive: false, canvas: null })}>
              <PenTool className="h-3.5 w-3.5" />
              Canvas
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setShowForm(true)}>
              <Plus className="h-3.5 w-3.5" />
              New Workflow
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {showForm && (
            <div className="max-w-lg mx-auto mb-6 p-4 rounded-lg border border-border bg-card">
              <h3 className="text-sm font-medium mb-3">New Workflow</h3>

              <div className="mb-4 space-y-2">
                <label className="text-xs font-medium text-foreground">Describe your workflow</label>
                <textarea
                  value={compileText}
                  onChange={(e) => setCompileText(e.target.value)}
                  placeholder="e.g. Every Monday morning, check if NIO rate was higher than last week and alert the quality team if it was"
                  rows={2}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={compileText.length < 10 || compileMutation.isPending}
                    onClick={() => compileMutation.mutate(compileText)}
                  >
                    {compileMutation.isPending ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    Compile
                  </Button>
                  {compileConfidence !== null && (
                    <span className="text-[10px] text-muted-foreground">
                      Confidence: {Math.round(compileConfidence * 100)}%
                    </span>
                  )}
                </div>
                {compileError && (
                  <p className="text-xs text-destructive">{compileError}</p>
                )}
                {compileWarnings.length > 0 && (
                  <div className="space-y-0.5">
                    {compileWarnings.map((w, i) => (
                      <p key={i} className="text-xs text-amber-500">{w}</p>
                    ))}
                  </div>
                )}
              </div>

              <WorkflowForm
                onSubmit={(data) => {
                  createMutation.mutate(data);
                  setFormInitial(undefined);
                  setCompileText("");
                  setCompileConfidence(null);
                  setCompileWarnings([]);
                  setCompileResult(null);
                }}
                onCancel={() => {
                  setShowForm(false);
                  setFormInitial(undefined);
                  setCompileText("");
                  setCompileConfidence(null);
                  setCompileWarnings([]);
                  setCompileError(null);
                  setCompileResult(null);
                }}
                initial={formInitial}
              />
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : workflows.length === 0 && !showForm ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center space-y-3">
                <Workflow className="h-10 w-10 text-muted-foreground mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-medium">No workflows yet</p>
                  <p className="text-xs text-muted-foreground max-w-xs">
                    Create automated rules like "If OEE drops below 85%, investigate root causes."
                  </p>
                </div>
                <Button size="sm" className="gap-1.5" onClick={() => setShowForm(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Create your first workflow
                </Button>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-3">
              {workflows.map((wf) => (
                <WorkflowCard
                  key={wf.id}
                  workflow={wf}
                  onToggle={() => toggleMutation.mutate(wf.id)}
                  onRun={() => runMutation.mutate(wf.id)}
                  onDelete={() => {
                    if (confirm(`Delete workflow "${wf.name}"?`)) {
                      deleteMutation.mutate(wf.id);
                    }
                  }}
                  onSelect={() => setSelectedId(wf.id === selectedId ? null : wf.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right panel: workflow detail / runs */}
      {selectedId && selectedWorkflow && (
        <div className="w-96 flex flex-col bg-card">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="font-medium text-sm">{selectedWorkflow.name}</h3>
            <p className="text-[10px] text-muted-foreground">{selectedWorkflow.description}</p>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <h4 className="text-xs font-medium text-muted-foreground mb-2">Recent Runs</h4>
            <WorkflowRunsList runs={selectedWorkflow.runs || []} />
          </div>
        </div>
      )}
    </div>
  );
}
