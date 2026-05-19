import { useState, useCallback, useEffect } from "react";
import { SidebarNav } from "./sidebar-nav";
import { ChatView } from "@/views/chat-view";
import { BoardView } from "@/views/board-view";
import { InboxView } from "@/views/inbox-view";
import { WorkflowsView } from "@/views/workflows-view";
import { SkillsView } from "@/views/skills-view";
import { CapabilitiesView } from "@/views/capabilities-view";
import { MissionControlView } from "@/views/mission-control-view";
import type { ViewMode, Board } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";
import type { AgentMessage } from "@/hooks/use-agent-runtime";
import type { ChatMode } from "@/components/chat/mode-selector";
import {
  getBoards,
  getBoard,
  createBoard,
  updateBoard,
  pinBlockToBoard,
  syncBoards,
} from "@/lib/board-store";
import { useQuery } from "@tanstack/react-query";

export function AppShell() {
  const [currentView, setCurrentView] = useState<ViewMode>("chat");
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
  const [boards, setBoards] = useState<Board[]>(getBoards);
  const [currentBoard, setCurrentBoard] = useState<Board | null>(null);
  const [chatMessages, setChatMessages] = useState<AgentMessage[]>([]);
  const [chatThreadId] = useState(() =>
    localStorage.getItem("fm_thread_id") ??
    (() => {
      const id = crypto.randomUUID();
      localStorage.setItem("fm_thread_id", id);
      return id;
    })()
  );
  const [chatMode, setChatMode] = useState<ChatMode>(
    () => (localStorage.getItem("fm_chat_mode") as ChatMode) || "agent"
  );
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(
    () => localStorage.getItem("fm_active_workflow") || null
  );

  const handleChatModeChange = useCallback((mode: ChatMode) => {
    setChatMode(mode);
    localStorage.setItem("fm_chat_mode", mode);
  }, []);

  const handleWorkflowIdChange = useCallback((id: string | null) => {
    setActiveWorkflowId(id);
    if (id) localStorage.setItem("fm_active_workflow", id);
    else localStorage.removeItem("fm_active_workflow");
  }, []);

  const [historyIndicator, setHistoryIndicator] = useState<string | null>(null);

  useEffect(() => {
    syncBoards().then(() => setBoards(getBoards())).catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    fetch(`/api/chat/history?threadId=${encodeURIComponent(chatThreadId)}&limit=30`, { signal: controller.signal })
      .then((res) => res.ok ? res.json() : [])
      .then((data: Array<{ id: string; role: string; content: string; blocks: unknown; createdAt: string }>) => {
        if (data.length > 0) {
          const restored: AgentMessage[] = data.map((m) => ({
            id: m.id,
            role: m.role as "user" | "assistant",
            content: m.content,
            blocks: m.blocks as any,
            timestamp: new Date(m.createdAt),
            status: "complete" as const,
          }));
          setChatMessages(restored);
          const lastTime = new Date(data[data.length - 1].createdAt);
          const minutesAgo = Math.round((Date.now() - lastTime.getTime()) / 60000);
          if (minutesAgo > 5) {
            const label = minutesAgo < 60
              ? `${minutesAgo} minutes ago`
              : minutesAgo < 1440
                ? `${Math.round(minutesAgo / 60)} hours ago`
                : `${Math.round(minutesAgo / 1440)} days ago`;
            setHistoryIndicator(`Continuing from ${label}`);
          }
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(timeout));
  }, [chatThreadId]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.objective) {
        setCurrentView("chat");
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("platform:auto-send", { detail: { message: detail.objective } })
          );
        }, 150);
      }
    };
    window.addEventListener("platform:start-investigation", handler);
    return () => window.removeEventListener("platform:start-investigation", handler);
  }, []);

  const { data: inboxCount = 0 } = useQuery<number>({
    queryKey: ["/api/inbox/count"],
    queryFn: async () => {
      try {
        const [approvalRes, notifRes] = await Promise.all([
          fetch("/api/inbox"),
          fetch("/api/notifications/count"),
        ]);
        let approvals = 0;
        let unread = 0;
        if (approvalRes.ok) {
          const data = await approvalRes.json();
          approvals = Array.isArray(data) ? data.length : 0;
        }
        if (notifRes.ok) {
          const data = await notifRes.json();
          unread = data.unread ?? 0;
        }
        return approvals + unread;
      } catch {
        return 0;
      }
    },
    refetchInterval: 10000,
  });

  const { data: activeTaskCount = 0 } = useQuery<number>({
    queryKey: ["/api/tasks/active/count"],
    queryFn: async () => {
      try {
        const res = await fetch("/api/tasks/active");
        if (!res.ok) return 0;
        const data = await res.json();
        return Array.isArray(data) ? data.length : 0;
      } catch {
        return 0;
      }
    },
    refetchInterval: 10000,
  });

  const handleViewChange = useCallback((view: ViewMode) => {
    setCurrentView(view);
  }, []);

  const handleNewBoard = useCallback(() => {
    const name = prompt("Board name:");
    if (!name) return;
    const board = createBoard(name);
    setBoards(getBoards());
    setSelectedBoardId(board.id);
    setCurrentBoard(board);
    setCurrentView("board");
  }, []);

  const handleSelectBoard = useCallback((id: string) => {
    setSelectedBoardId(id);
    setCurrentBoard(getBoard(id));
    setCurrentView("board");
  }, []);

  const handleUpdateBoard = useCallback((updated: Board) => {
    updateBoard(updated);
    setCurrentBoard(updated);
    setBoards(getBoards());
  }, []);

  const handlePinBlock = useCallback(
    (block: DeepResponseBlock) => {
      let targetBoardId = selectedBoardId;

      if (!targetBoardId) {
        const existing = getBoards();
        if (existing.length === 0) {
          const board = createBoard("My Board");
          targetBoardId = board.id;
        } else {
          targetBoardId = existing[0].id;
        }
      }

      pinBlockToBoard(targetBoardId, block);
      setBoards(getBoards());
      setSelectedBoardId(targetBoardId);
      setCurrentBoard(getBoard(targetBoardId));
    },
    [selectedBoardId]
  );

  return (
    <div className="h-screen flex overflow-hidden bg-background">
      <SidebarNav
        currentView={currentView}
        onViewChange={handleViewChange}
        inboxCount={inboxCount}
        activeTaskCount={activeTaskCount}
        boards={boards.map((b) => ({ id: b.id, name: b.name }))}
        onNewBoard={handleNewBoard}
        onSelectBoard={handleSelectBoard}
        selectedBoardId={selectedBoardId}
      />

      <main className="flex-1 overflow-hidden">
        <div className="h-full" style={{ display: currentView === "chat" ? "block" : "none" }}>
          <ChatView
            onPinBlock={handlePinBlock}
            messages={chatMessages}
            setMessages={setChatMessages}
            threadId={chatThreadId}
            historyIndicator={historyIndicator}
            chatMode={chatMode}
            onChatModeChange={handleChatModeChange}
            activeWorkflowId={activeWorkflowId}
            onWorkflowIdChange={handleWorkflowIdChange}
          />
        </div>
        <div className="h-full" style={{ display: currentView === "board" ? "block" : "none" }}>
          <BoardView board={currentBoard} onUpdateBoard={handleUpdateBoard} />
        </div>
        <div className="h-full" style={{ display: currentView === "inbox" ? "block" : "none" }}>
          <InboxView />
        </div>
        <div className="h-full" style={{ display: currentView === "workflows" ? "block" : "none" }}>
          <WorkflowsView />
        </div>
        <div className="h-full" style={{ display: currentView === "skills" ? "block" : "none" }}>
          <SkillsView />
        </div>
        <div className="h-full" style={{ display: currentView === "capabilities" ? "block" : "none" }}>
          <CapabilitiesView />
        </div>
        {currentView === "mission-control" && <MissionControlView />}
      </main>
    </div>
  );
}
