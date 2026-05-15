import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, Clock, Shield, Loader2, Bell, AlertTriangle, Info } from "lucide-react";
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

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  severity: "info" | "warning" | "critical";
  persona: string | null;
  taskId: string | null;
  read: boolean;
  createdAt: string;
}

export function InboxView() {
  const [activeTab, setActiveTab] = useState<"approvals" | "notifications">("approvals");
  const queryClient = useQueryClient();

  const { data: approvals = [], isLoading: approvalsLoading } = useQuery<PendingApproval[]>({
    queryKey: ["/api/inbox"],
    queryFn: async () => {
      const res = await fetch("/api/inbox");
      if (!res.ok) throw new Error("Failed to fetch inbox");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const { data: notifications = [], isLoading: notificationsLoading } = useQuery<Notification[]>({
    queryKey: ["/api/notifications"],
    queryFn: async () => {
      const res = await fetch("/api/notifications?limit=50");
      if (!res.ok) throw new Error("Failed to fetch notifications");
      return res.json();
    },
    refetchInterval: 10000,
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

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to mark read");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      queryClient.invalidateQueries({ queryKey: ["/api/inbox/count"] });
    },
  });

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
        <div>
          <h2 className="font-semibold text-lg">Agent Inbox</h2>
          <p className="text-xs text-muted-foreground">
            Approvals, notifications, and alerts from your agents
          </p>
        </div>
        <Badge variant="outline" className="gap-1">
          <Shield className="h-3 w-3" />
          {approvals.length} pending
        </Badge>
      </div>

      <div className="flex gap-1 px-6 pt-3 border-b border-border shrink-0">
        <button
          onClick={() => setActiveTab("approvals")}
          className={cn(
            "px-3 py-2 text-sm font-medium border-b-2 transition-colors",
            activeTab === "approvals"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          Approvals
          {approvals.length > 0 && (
            <span className="ml-1.5 text-[10px] bg-destructive text-destructive-foreground rounded-full px-1.5 py-0.5">
              {approvals.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("notifications")}
          className={cn(
            "px-3 py-2 text-sm font-medium border-b-2 transition-colors",
            activeTab === "notifications"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          Notifications
          {unreadCount > 0 && (
            <span className="ml-1.5 text-[10px] bg-amber-500 text-white rounded-full px-1.5 py-0.5">
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {activeTab === "approvals" && (
          <>
            {approvalsLoading ? (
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
          </>
        )}

        {activeTab === "notifications" && (
          <>
            {notificationsLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="text-center py-12 space-y-2">
                <Bell className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">No notifications yet</p>
              </div>
            ) : (
              <div className="max-w-2xl mx-auto space-y-2">
                {notifications.map((notif) => (
                  <NotificationCard
                    key={notif.id}
                    notification={notif}
                    onMarkRead={() => markReadMutation.mutate(notif.id)}
                  />
                ))}
              </div>
            )}
          </>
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

function NotificationCard({
  notification,
  onMarkRead,
}: {
  notification: Notification;
  onMarkRead: () => void;
}) {
  const age = getRelativeTime(notification.createdAt);
  const SeverityIcon = notification.severity === "critical"
    ? XCircle
    : notification.severity === "warning"
      ? AlertTriangle
      : Info;
  const severityColor = notification.severity === "critical"
    ? "text-destructive"
    : notification.severity === "warning"
      ? "text-amber-500"
      : "text-blue-500";

  return (
    <Card
      className={cn(
        "cursor-pointer transition-colors",
        !notification.read && "bg-primary/5 border-primary/20"
      )}
      onClick={!notification.read ? onMarkRead : undefined}
    >
      <CardContent className="p-3 flex items-start gap-3">
        <SeverityIcon className={cn("h-4 w-4 mt-0.5 shrink-0", severityColor)} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className={cn("text-sm truncate", !notification.read && "font-medium")}>
              {notification.title}
            </span>
            <span className="text-[10px] text-muted-foreground shrink-0">{age}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{notification.body}</p>
        </div>
        {!notification.read && (
          <div className="h-2 w-2 rounded-full bg-primary shrink-0 mt-1.5" />
        )}
      </CardContent>
    </Card>
  );
}

function getRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
