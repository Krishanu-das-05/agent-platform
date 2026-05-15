import { useState, useEffect, useRef, useCallback } from "react";
import type { Widget } from "@shared/board-types";
import type { DeepResponseBlock } from "@shared/schema";

interface WidgetDataState {
  data: DeepResponseBlock | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: Date | null;
}

export function useWidgetData(widget: Widget): WidgetDataState {
  const [state, setState] = useState<WidgetDataState>({
    data: widget.lastData || null,
    isLoading: false,
    error: null,
    lastUpdated: null,
  });
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchQueryData = useCallback(async (sql: string, connectorId?: string): Promise<DeepResponseBlock | null> => {
    const body: Record<string, unknown> = { sql };
    if (connectorId) body.connectorId = connectorId;
    const res = await fetch("/api/board/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Query failed" }));
      throw new Error(err.error || "Query failed");
    }
    const data = await res.json();
    return {
      type: "table",
      title: widget.title || "Query Result",
      headers: data.columns,
      rows: data.rows.map((row: Record<string, unknown>) => data.columns.map((col: string) => String(row[col] ?? ""))),
    } as unknown as DeepResponseBlock;
  }, [widget.title]);

  const refresh = useCallback(async () => {
    const ds = widget.dataSource;

    if (ds.type === "static") {
      setState({ data: ds.data, isLoading: false, error: null, lastUpdated: new Date() });
      return;
    }

    if (ds.type === "query") {
      setState((s) => ({ ...s, isLoading: true, error: null }));
      try {
        const data = await fetchQueryData(ds.sql, ds.connectorId);
        setState({ data, isLoading: false, error: null, lastUpdated: new Date() });
      } catch (err) {
        setState((s) => ({ ...s, isLoading: false, error: err instanceof Error ? err.message : "Failed" }));
      }
      return;
    }

    if (ds.type === "agent") {
      setState((s) => ({ ...s, isLoading: true, error: null }));
      try {
        const res = await fetch("/api/board/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sql: `/* agent objective: ${ds.objective} */` }),
        });
        if (!res.ok) throw new Error("Agent widget not yet supported for live execution");
        setState((s) => ({ ...s, isLoading: false, error: "Agent widgets run on-demand via chat" }));
      } catch (err) {
        setState((s) => ({ ...s, isLoading: false, error: err instanceof Error ? err.message : "Failed" }));
      }
      return;
    }

    // subscription type — no fetch, data arrives via events
    if (ds.type === "subscription") {
      setState((s) => ({ ...s, isLoading: false, error: null }));
    }
  }, [widget.dataSource, fetchQueryData]);

  useEffect(() => {
    refresh();

    const ds = widget.dataSource;
    if (ds.type === "query" && ds.refreshMs && ds.refreshMs > 0) {
      intervalRef.current = setInterval(refresh, ds.refreshMs);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [widget.dataSource, refresh]);

  return state;
}
