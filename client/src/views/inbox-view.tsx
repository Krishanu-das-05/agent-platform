import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, Clock, Shield, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface PendingApproval {
  id: string;
  taskId: string;
  userId: string;
  agentId: string;
  toolName: string;
  tier: number;
  reason: string;
  toolInput: Record<string, unknown>;
  status: string;
  createdAt: string;
}

export function InboxView() {
  const queryClient = useQueryClient();

  const { data: approvals = [], isLoading } = useQuery<PendingApproval[]>({
    queryKey: ["/api/inbox"],
    queryFn: async () => {
      const res = await fetch("/api/inbox");
      if (!res.ok) throw new Error("Failed to fetch inbox");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/inbox/${id}/approve`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to approve");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/inbox"] }),
  });

  const rejectMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/inbox/${id}/reject`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to reject");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/inbox"] }),
  });

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
        <div>
          <h2 className="font-semibold text-lg">Agent Inbox</h2>
          <p className="text-xs text-muted-foreground">
            Approve or reject actions that require human oversight
          </p>
        </div>
        <Badge variant="outline" className="gap-1">
          <Shield className="h-3 w-3" />
          {approvals.length} pending
        </Badge>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : approvals.length === 0 ? (
          <div className="text-center py-12 space-y-2">
            <CheckCircle2 className="h-8 w-8 text-green-500 mx-auto" />
            <p className="text-sm text-muted-foreground">All clear — no pending approvals</p>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-3">
            {approvals.map((approval) => (
              <ApprovalCard
                key={approval.id}
                approval={approval}
                onApprove={() => approveMutation.mutate(approval.id)}
                onReject={() => rejectMutation.mutate(approval.id)}
                isLoading={approveMutation.isPending || rejectMutation.isPending}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ApprovalCard({
  approval,
  onApprove,
  onReject,
  isLoading,
}: {
  approval: PendingApproval;
  onApprove: () => void;
  onReject: () => void;
  isLoading: boolean;
}) {
  const tierLabel = approval.tier === 1 ? "ADVISE" : approval.tier === 2 ? "ACT" : "READ";
  const tierColor = approval.tier === 2 ? "destructive" : "secondary";
  const age = Math.round((Date.now() - new Date(approval.createdAt).getTime()) / 60000);

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-medium">{approval.toolName}</span>
              <Badge variant={tierColor} className="text-[10px]">
                Tier {approval.tier} • {tierLabel}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">{approval.reason}</p>
          </div>
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            {age}m ago
          </div>
        </div>

        {approval.toolInput && Object.keys(approval.toolInput).length > 0 && (
          <pre className="text-[10px] bg-muted rounded p-2 overflow-x-auto max-h-24">
            {JSON.stringify(approval.toolInput, null, 2)}
          </pre>
        )}

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Agent: {approval.agentId}</span>
          <span>•</span>
          <span className="font-mono">{approval.taskId.slice(0, 8)}</span>
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            size="sm"
            className="gap-1 flex-1"
            onClick={onApprove}
            disabled={isLoading}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1 flex-1"
            onClick={onReject}
            disabled={isLoading}
          >
            <XCircle className="h-3.5 w-3.5" />
            Reject
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
