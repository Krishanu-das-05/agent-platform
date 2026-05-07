import { useState, useRef, useCallback } from "react";
import { useThreadHistory, type ThreadSummary } from "@/hooks/use-thread-history";
import { useDeepAgent, type DeepMessage } from "@/lib/deep-agent-context";
import { getUserId } from "@/lib/copilot-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  X, Plus, Loader2, Trash2, Pencil, MessageSquare,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow, isToday, isYesterday, subDays, isAfter } from "date-fns";

interface ThreadHistorySidebarProps {
  open: boolean;
  onClose: () => void;
}

export function ThreadHistorySidebar({ open, onClose }: ThreadHistorySidebarProps) {
  const { threads, isLoading, isFetchingNextPage, hasMore, fetchMore, deleteThread, renameThread } = useThreadHistory();
  const { threadId: activeThreadId, isStreaming, handleNewChat, loadThread } = useDeepAgent();
  const [loadingThreadId, setLoadingThreadId] = useState<string | null>(null);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const handleLoadThread = useCallback(async (thread: ThreadSummary) => {
    if (thread.threadId === activeThreadId) return;
    setLoadingThreadId(thread.threadId);
    try {
      const res = await fetch(`/api/deep-agent/threads/${thread.threadId}/messages`, {
        headers: { "x-user-id": getUserId() },
      });
      if (!res.ok) throw new Error("Failed to load thread");
      const data = await res.json();
      const messages: DeepMessage[] = (data.messages || []).map((m: Record<string, unknown>) => ({
        ...m,
        timestamp: new Date(m.timestamp as string),
      }));
      loadThread(thread.threadId, messages);
    } catch (err) {
      console.error("Failed to load thread:", err);
    } finally {
      setLoadingThreadId(null);
    }
  }, [activeThreadId, loadThread]);

  const handleRenameStart = useCallback((thread: ThreadSummary) => {
    setRenamingThreadId(thread.threadId);
    setRenameValue(thread.title);
    setTimeout(() => renameInputRef.current?.select(), 50);
  }, []);

  const handleRenameSubmit = useCallback(() => {
    if (renamingThreadId && renameValue.trim()) {
      renameThread(renamingThreadId, renameValue.trim());
    }
    setRenamingThreadId(null);
    setRenameValue("");
  }, [renamingThreadId, renameValue, renameThread]);

  const handleDelete = useCallback((threadId: string) => {
    deleteThread(threadId);
    setConfirmDeleteId(null);
  }, [deleteThread]);

  const grouped = groupThreadsByDate(threads);

  return (
    <div
      className={cn(
        "h-full border-r bg-card flex flex-col transition-all duration-200 overflow-hidden",
        open ? "w-[260px] min-w-[260px]" : "w-0 min-w-0 border-r-0"
      )}
    >
      <div className="flex items-center justify-between px-3 py-2 border-b shrink-0">
        <span className="text-xs font-semibold text-muted-foreground">History</span>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { handleNewChat(); }}>
            <Plus className="h-3 w-3" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onClose}>
            <X className="h-3 w-3" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-1.5 py-2 space-y-3">
        {isLoading ? (
          <div className="space-y-2 px-1.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded bg-muted/50 animate-pulse" />
            ))}
          </div>
        ) : threads.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-center px-4">
            <MessageSquare className="h-6 w-6 text-muted-foreground/40 mb-2" />
            <p className="text-[11px] text-muted-foreground/60">No investigations yet</p>
            <p className="text-[10px] text-muted-foreground/40 mt-1">Start a new analysis to see it here</p>
          </div>
        ) : (
          <>
            {grouped.map((group) => (
              <div key={group.label}>
                <p className="text-[10px] font-medium text-muted-foreground/60 uppercase tracking-wider px-2 mb-1">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.threads.map((thread) => {
                    const isActive = thread.threadId === activeThreadId;
                    const isLoadingThis = loadingThreadId === thread.threadId;
                    const isRenaming = renamingThreadId === thread.threadId;
                    const isConfirmingDelete = confirmDeleteId === thread.threadId;

                    return (
                      <div
                        key={thread.threadId}
                        className={cn(
                          "group relative rounded-md px-2 py-1.5 cursor-pointer transition-colors",
                          isActive
                            ? "bg-violet-500/10 border border-violet-400/20"
                            : "hover:bg-muted/50"
                        )}
                        onClick={() => !isRenaming && handleLoadThread(thread)}
                      >
                        {isRenaming ? (
                          <Input
                            ref={renameInputRef}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={handleRenameSubmit}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleRenameSubmit();
                              if (e.key === "Escape") { setRenamingThreadId(null); setRenameValue(""); }
                            }}
                            className="h-6 text-[11px] px-1"
                            onClick={(e) => e.stopPropagation()}
                            autoFocus
                          />
                        ) : (
                          <>
                            <p className="text-[11px] leading-tight line-clamp-2 pr-10">
                              {isLoadingThis && <Loader2 className="inline h-2.5 w-2.5 mr-1 animate-spin" />}
                              {thread.title}
                            </p>
                            <p className="text-[9px] text-muted-foreground/50 mt-0.5">
                              {thread.messageCount} msg{thread.messageCount !== 1 ? "s" : ""} · {formatDistanceToNow(new Date(thread.updatedAt), { addSuffix: true })}
                            </p>
                          </>
                        )}

                        {!isRenaming && (
                          <div className="absolute right-1 top-1 hidden group-hover:flex items-center gap-0.5">
                            <button
                              className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted"
                              onClick={(e) => { e.stopPropagation(); handleRenameStart(thread); }}
                              title="Rename"
                            >
                              <Pencil className="h-2.5 w-2.5 text-muted-foreground" />
                            </button>
                            {isConfirmingDelete ? (
                              <button
                                className="h-5 w-5 flex items-center justify-center rounded bg-destructive/20 hover:bg-destructive/30"
                                onClick={(e) => { e.stopPropagation(); handleDelete(thread.threadId); }}
                                title="Confirm delete"
                              >
                                <Trash2 className="h-2.5 w-2.5 text-destructive" />
                              </button>
                            ) : (
                              <button
                                className={cn(
                                  "h-5 w-5 flex items-center justify-center rounded hover:bg-muted",
                                  isActive && isStreaming && "opacity-30 pointer-events-none"
                                )}
                                onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(thread.threadId); }}
                                title="Delete"
                              >
                                <Trash2 className="h-2.5 w-2.5 text-muted-foreground" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {hasMore && (
              <div className="px-2 pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full h-7 text-[10px]"
                  onClick={() => fetchMore()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? <Loader2 className="h-3 w-3 animate-spin" /> : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface DateGroup {
  label: string;
  threads: ThreadSummary[];
}

function groupThreadsByDate(threads: ThreadSummary[]): DateGroup[] {
  const groups: DateGroup[] = [];
  const today: ThreadSummary[] = [];
  const yesterday: ThreadSummary[] = [];
  const lastWeek: ThreadSummary[] = [];
  const older: ThreadSummary[] = [];

  const sevenDaysAgo = subDays(new Date(), 7);

  for (const thread of threads) {
    const date = new Date(thread.updatedAt);
    if (isToday(date)) today.push(thread);
    else if (isYesterday(date)) yesterday.push(thread);
    else if (isAfter(date, sevenDaysAgo)) lastWeek.push(thread);
    else older.push(thread);
  }

  if (today.length > 0) groups.push({ label: "Today", threads: today });
  if (yesterday.length > 0) groups.push({ label: "Yesterday", threads: yesterday });
  if (lastWeek.length > 0) groups.push({ label: "Last 7 Days", threads: lastWeek });
  if (older.length > 0) groups.push({ label: "Older", threads: older });

  return groups;
}
