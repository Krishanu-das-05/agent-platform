import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  MessageCircle,
  LayoutDashboard,
  Inbox,
  Workflow,
  Activity,
  Brain,
  Blocks,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings,
  Factory,
} from "lucide-react";
import type { ViewMode } from "@shared/board-types";

interface SidebarNavProps {
  currentView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  inboxCount?: number;
  activeTaskCount?: number;
  boards?: Array<{ id: string; name: string }>;
  onNewBoard?: () => void;
  onSelectBoard?: (id: string) => void;
  selectedBoardId?: string | null;
}

export function SidebarNav({
  currentView,
  onViewChange,
  inboxCount = 0,
  activeTaskCount = 0,
  boards = [],
  onNewBoard,
  onSelectBoard,
  selectedBoardId,
}: SidebarNavProps) {
  const [collapsed, setCollapsed] = useState(false);

  const navItems: Array<{
    id: ViewMode;
    label: string;
    icon: typeof MessageCircle;
    badge?: number;
    badgeColor?: "destructive" | "amber";
  }> = [
    { id: "chat", label: "Chat", icon: MessageCircle },
    { id: "board", label: "Boards", icon: LayoutDashboard },
    { id: "inbox", label: "Inbox", icon: Inbox, badge: inboxCount },
    { id: "workflows", label: "Workflows", icon: Workflow },
    { id: "skills", label: "Skills", icon: Brain },
    { id: "capabilities", label: "Capabilities", icon: Blocks },
    { id: "mission-control", label: "Mission Control", icon: Activity, badge: activeTaskCount || undefined, badgeColor: "amber" },
  ];

  return (
    <aside
      className={cn(
        "h-full border-r border-border bg-card flex flex-col transition-all duration-200",
        collapsed ? "w-14" : "w-56"
      )}
    >
      <div className="flex items-center gap-2 h-14 px-3 border-b border-border shrink-0">
        <Factory className="h-5 w-5 text-primary shrink-0" />
        {!collapsed && (
          <span className="font-semibold text-sm truncate">Agent Platform</span>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto h-7 w-7 shrink-0"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      <nav className="flex-1 py-2 px-2 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => onViewChange(item.id)}
            className={cn(
              "w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-sm transition-colors",
              currentView === item.id
                ? "bg-primary/10 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="truncate">{item.label}</span>
                {item.badge ? (
                  <span className={cn(
                    "ml-auto text-[10px] font-bold rounded-full h-4 min-w-4 flex items-center justify-center px-1",
                    item.badgeColor === "amber"
                      ? "bg-amber-500 text-white"
                      : "bg-destructive text-destructive-foreground"
                  )}>
                    {item.badge}
                  </span>
                ) : null}
              </>
            )}
            {collapsed && item.badge ? (
              <span className={cn(
                "absolute left-8 top-0 text-[10px] font-bold rounded-full h-3.5 min-w-3.5 flex items-center justify-center px-0.5",
                item.badgeColor === "amber"
                  ? "bg-amber-500 text-white"
                  : "bg-destructive text-destructive-foreground"
              )}>
                {item.badge}
              </span>
            ) : null}
          </button>
        ))}

        {!collapsed && currentView === "board" && (
          <div className="pt-3 mt-3 border-t border-border">
            <div className="flex items-center justify-between px-2 mb-1">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                Boards
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5"
                onClick={onNewBoard}
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
            {boards.map((board) => (
              <button
                key={board.id}
                onClick={() => onSelectBoard?.(board.id)}
                className={cn(
                  "w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors truncate",
                  selectedBoardId === board.id
                    ? "bg-muted text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                )}
              >
                {board.name}
              </button>
            ))}
            {boards.length === 0 && (
              <p className="text-[10px] text-muted-foreground px-2.5 py-1">
                No boards yet
              </p>
            )}
          </div>
        )}
      </nav>

      <div className="p-2 border-t border-border shrink-0">
        <button
          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
}
