import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Loader2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkflowCard, type WorkflowData } from "@/components/workflows/workflow-card";
import { WorkflowForm, type WorkflowDefinition } from "@/components/workflows/workflow-form";
import { WorkflowRunsList, type WorkflowRun } from "@/components/workflows/workflow-runs-list";

export function WorkflowsView() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
          <Button size="sm" className="gap-1.5" onClick={() => setShowForm(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Workflow
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {showForm && (
            <div className="max-w-lg mx-auto mb-6 p-4 rounded-lg border border-border bg-card">
              <h3 className="text-sm font-medium mb-3">New Workflow</h3>
              <WorkflowForm
                onSubmit={(data) => createMutation.mutate(data)}
                onCancel={() => setShowForm(false)}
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
