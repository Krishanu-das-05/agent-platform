import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { getUserId } from "@/lib/copilot-utils";
import { useCallback } from "react";

export interface ThreadSummary {
  threadId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

interface ThreadsPage {
  threads: ThreadSummary[];
  nextCursor: string | null;
}

const THREADS_QUERY_KEY = ["/api/deep-agent/threads"];
const PAGE_SIZE = 20;

export function useThreadHistory() {
  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery<ThreadsPage>({
    queryKey: THREADS_QUERY_KEY,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (pageParam) params.set("cursor", pageParam as string);
      const res = await fetch(`/api/deep-agent/threads?${params}`, {
        headers: { "x-user-id": getUserId() },
      });
      if (!res.ok) throw new Error("Failed to fetch threads");
      return res.json();
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 60_000,
  });

  const threads: ThreadSummary[] = data?.pages.flatMap((p) => p.threads) ?? [];

  const deleteMutation = useMutation({
    mutationFn: async (threadId: string) => {
      const res = await fetch(`/api/deep-agent/threads/${threadId}`, {
        method: "DELETE",
        headers: { "x-user-id": getUserId() },
      });
      if (!res.ok) throw new Error("Failed to delete thread");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
    },
  });

  const renameMutation = useMutation({
    mutationFn: async ({ threadId, title }: { threadId: string; title: string }) => {
      const res = await fetch(`/api/deep-agent/threads/${threadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-user-id": getUserId() },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error("Failed to rename thread");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
    },
  });

  const invalidateThreads = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
  }, []);

  return {
    threads,
    isLoading,
    isFetchingNextPage,
    hasMore: !!hasNextPage,
    fetchMore: fetchNextPage,
    deleteThread: deleteMutation.mutate,
    renameThread: (threadId: string, title: string) => renameMutation.mutate({ threadId, title }),
    invalidateThreads,
  };
}
