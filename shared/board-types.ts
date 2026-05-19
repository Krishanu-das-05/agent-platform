import type { DeepResponseBlock } from "./schema";

export interface Board {
  id: string;
  name: string;
  widgets: Widget[];
  layout: "grid" | "freeform";
  refreshIntervalMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Widget {
  id: string;
  type: DeepResponseBlock["type"];
  position: { x: number; y: number; w: number; h: number };
  dataSource: WidgetDataSource;
  config: Record<string, unknown>;
  lastData?: DeepResponseBlock;
  title?: string;
}

export type WidgetDataSource =
  | { type: "static"; data: DeepResponseBlock }
  | { type: "query"; sql: string; connectorId?: string; refreshMs?: number }
  | { type: "agent"; objective: string; schedule?: string }
  | { type: "subscription"; eventFilter: string };

export type ViewMode = "chat" | "board" | "inbox" | "workflows" | "mission-control" | "skills" | "capabilities";
