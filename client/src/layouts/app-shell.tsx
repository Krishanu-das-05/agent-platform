import { useState, useCallback, useEffect } from "react";
import { SidebarNav } from "./sidebar-nav";
import { ChatView } from "@/views/chat-view";
import { BoardView } from "@/views/board-view";
import { InboxView } from "@/views/inbox-view";
import { WorkflowsView } from "@/views/workflows-view";
import { SkillsView } from "@/views/skills-view";
import { MissionControlView } from "@/views/mission-control-view";
import type { ViewMode, Board } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";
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

  useEffect(() => {
    syncBoards().then(() => setBoards(getBoards())).catch(() => {});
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
        {currentView === "chat" && <ChatView onPinBlock={handlePinBlock} />}
        {currentView === "board" && (
          <BoardView board={currentBoard} onUpdateBoard={handleUpdateBoard} />
        )}
        {currentView === "inbox" && <InboxView />}
        {currentView === "workflows" && <WorkflowsView />}
        {currentView === "skills" && <SkillsView />}
        {currentView === "mission-control" && <MissionControlView />}
      </main>
    </div>
  );
}
