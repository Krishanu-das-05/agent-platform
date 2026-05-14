import { useState, useCallback, useRef, useEffect } from "react";
import ReactGridLayout from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WidgetCard } from "@/components/board/widget-card";
import { AddWidgetDialog } from "@/components/board/add-widget-dialog";
import type { Board, Widget, WidgetDataSource } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";
import { addWidget } from "@/lib/board-store";
import { cn } from "@/lib/utils";
import { v4 as uuidv4 } from "uuid";

type GridLayout = { i: string; x: number; y: number; w: number; h: number; minW?: number; minH?: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Grid = ReactGridLayout as any;

interface BoardViewProps {
  board: Board | null;
  onUpdateBoard?: (board: Board) => void;
}

export function BoardView({ board, onUpdateBoard }: BoardViewProps) {
  const [editMode, setEditMode] = useState(false);
  const [showAddWidget, setShowAddWidget] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(1200);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(containerRef.current);
    setContainerWidth(containerRef.current.offsetWidth);
    return () => observer.disconnect();
  }, []);

  const handleLayoutChange = useCallback(
    (layout: Array<{ i: string; x: number; y: number; w: number; h: number }>) => {
      if (!board || !onUpdateBoard) return;
      const updated: Board = {
        ...board,
        widgets: board.widgets.map((w) => {
          const item = layout.find((l) => l.i === w.id);
          if (item) {
            return { ...w, position: { x: item.x, y: item.y, w: item.w, h: item.h } };
          }
          return w;
        }),
        updatedAt: new Date().toISOString(),
      };
      onUpdateBoard(updated);
    },
    [board, onUpdateBoard]
  );

  const handleRemoveWidget = useCallback(
    (widgetId: string) => {
      if (!board || !onUpdateBoard) return;
      onUpdateBoard({
        ...board,
        widgets: board.widgets.filter((w) => w.id !== widgetId),
        updatedAt: new Date().toISOString(),
      });
    },
    [board, onUpdateBoard]
  );

  const handleAddWidget = useCallback(
    (config: { title: string; dataSource: WidgetDataSource; type: DeepResponseBlock["type"] }) => {
      if (!board || !onUpdateBoard) return;

      const maxY = board.widgets.reduce((max, w) => Math.max(max, w.position.y + w.position.h), 0);
      const newWidget: Widget = {
        id: uuidv4(),
        type: config.type,
        position: { x: 0, y: maxY, w: 6, h: 4 },
        dataSource: config.dataSource,
        config: {},
        title: config.title,
      };

      onUpdateBoard({
        ...board,
        widgets: [...board.widgets, newWidget],
        updatedAt: new Date().toISOString(),
      });
      setShowAddWidget(false);
    },
    [board, onUpdateBoard]
  );

  if (!board) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-2">
          <p className="text-muted-foreground text-sm">No board selected</p>
          <p className="text-xs text-muted-foreground">
            Create a board or pin blocks from the chat
          </p>
        </div>
      </div>
    );
  }

  if (board.widgets.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-3">
          <h3 className="font-medium text-foreground">{board.name}</h3>
          <p className="text-sm text-muted-foreground">
            This board is empty. Pin blocks from the chat or add widgets manually.
          </p>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowAddWidget(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add widget
          </Button>
          {showAddWidget && (
            <AddWidgetDialog onAdd={handleAddWidget} onCancel={() => setShowAddWidget(false)} />
          )}
        </div>
      </div>
    );
  }

  const layoutItems: GridLayout[] = board.widgets.map((w) => ({
    i: w.id,
    x: w.position.x,
    y: w.position.y,
    w: w.position.w,
    h: w.position.h,
    minW: 2,
    minH: 2,
  }));

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0">
        <h2 className="font-medium text-sm">{board.name}</h2>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1"
            onClick={() => setShowAddWidget(true)}
          >
            <Plus className="h-3 w-3" />
            Add Widget
          </Button>
          <Button
            variant={editMode ? "default" : "ghost"}
            size="sm"
            className="h-7 text-xs gap-1"
            onClick={() => setEditMode(!editMode)}
          >
            <Settings className="h-3 w-3" />
            {editMode ? "Done" : "Edit"}
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 overflow-y-auto p-4">
        <Grid
          className="layout"
          layout={layoutItems}
          cols={12}
          rowHeight={80}
          width={containerWidth - 32}
          isDraggable={editMode}
          isResizable={editMode}
          onLayoutChange={handleLayoutChange}
          compactType="vertical"
          margin={[12, 12]}
        >
          {board.widgets.map((widget) => (
            <div key={widget.id}>
              <WidgetCard
                widget={widget}
                editMode={editMode}
                onRemove={() => handleRemoveWidget(widget.id)}
              />
            </div>
          ))}
        </Grid>
      </div>

      {showAddWidget && (
        <AddWidgetDialog onAdd={handleAddWidget} onCancel={() => setShowAddWidget(false)} />
      )}
    </div>
  );
}
