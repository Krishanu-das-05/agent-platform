import { v4 as uuidv4 } from "uuid";
import type { Board, Widget } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";

const STORAGE_KEY = "agent_platform_boards";

function loadBoards(): Board[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveBoards(boards: Board[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(boards));
}

function persistToServer(board: Board): void {
  try {
    fetch("/api/boards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: board.id, name: board.name, widgets: board.widgets }),
    }).catch(() => {});
  } catch {}
}

function deleteFromServer(id: string): void {
  try {
    fetch(`/api/boards/${id}`, { method: "DELETE" }).catch(() => {});
  } catch {}
}

export async function syncBoards(): Promise<void> {
  try {
    const res = await fetch("/api/boards");
    if (!res.ok) return;
    const serverBoards: Board[] = await res.json();
    if (!Array.isArray(serverBoards) || serverBoards.length === 0) return;

    const local = loadBoards();
    const localMap = new Map(local.map(b => [b.id, b]));

    for (const sb of serverBoards) {
      const existing = localMap.get(sb.id);
      if (!existing || new Date(sb.updatedAt) > new Date(existing.updatedAt)) {
        localMap.set(sb.id, sb);
      }
    }

    saveBoards([...localMap.values()]);
  } catch {}
}

export function getBoards(): Board[] {
  return loadBoards();
}

export function getBoard(id: string): Board | null {
  return loadBoards().find((b) => b.id === id) || null;
}

export function createBoard(name: string): Board {
  const board: Board = {
    id: uuidv4(),
    name,
    widgets: [],
    layout: "grid",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const boards = loadBoards();
  boards.push(board);
  saveBoards(boards);
  persistToServer(board);
  return board;
}

export function updateBoard(updated: Board): void {
  const boards = loadBoards();
  const idx = boards.findIndex((b) => b.id === updated.id);
  if (idx >= 0) {
    boards[idx] = { ...updated, updatedAt: new Date().toISOString() };
    saveBoards(boards);
    persistToServer(boards[idx]);
  }
}

export function deleteBoard(id: string): void {
  const boards = loadBoards().filter((b) => b.id !== id);
  saveBoards(boards);
  deleteFromServer(id);
}

export function pinBlockToBoard(boardId: string, block: DeepResponseBlock, title?: string): Widget {
  const boards = loadBoards();
  const board = boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Board ${boardId} not found`);

  const maxY = board.widgets.reduce((max, w) => Math.max(max, w.position.y + w.position.h), 0);

  const widget: Widget = {
    id: uuidv4(),
    type: block.type,
    position: { x: 0, y: maxY, w: 6, h: 4 },
    dataSource: { type: "static", data: block },
    config: {},
    title: title || getBlockTitle(block),
  };

  board.widgets.push(widget);
  board.updatedAt = new Date().toISOString();
  saveBoards(boards);
  persistToServer(board);
  return widget;
}

export function addWidget(boardId: string, widget: Widget): void {
  const boards = loadBoards();
  const board = boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Board ${boardId} not found`);
  board.widgets.push(widget);
  board.updatedAt = new Date().toISOString();
  saveBoards(boards);
  persistToServer(board);
}

function getBlockTitle(block: DeepResponseBlock): string | undefined {
  if ("title" in block && block.title) return block.title as string;
  if (block.type === "summary") return "Summary";
  if (block.type === "metric_cards") return "Metrics";
  return undefined;
}
