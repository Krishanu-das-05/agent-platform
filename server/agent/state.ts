import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";
import type { ResponseBlock } from "@shared/schema";

interface SqlQueryRecord {
  sql: string;
  rowCount: number;
  summary: string;
}

interface UserContext {
  selectedDay: string | null;
  selectedStation: string | null;
  selectedType: string | null;
  selectedHour: number | null;
  dateRange: { from: string; to: string } | null;
  includePlanned?: boolean;
  includeAbnehmer?: boolean;
  includeZubringer?: boolean;
}

interface AnalystDataSet {
  query: string;
  columns: string[];
  rows: Record<string, unknown>[];
  summary: string;
}

interface AgentDataStatistics {
  latestKpiDate: string | null;
  latestDowntimeDate: string | null;
  avgDailyDowntimeMinutes: number | null;
  avgDailyDelta: number | null;
  downtimeTypeDistribution: Array<{ type: string; percentage: number }>;
  topClassification2: Array<{ name: string; count: number }>;
}

export interface FaultCodeLookup {
  code: string;
  error_text: string;
  full_error: string;
}

export const AgentState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),

  routerAction: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  dataRequest: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  schemaContext: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  sqlQueries: Annotation<SqlQueryRecord[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  analystFindings: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  userContext: Annotation<UserContext | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  analystDataSets: Annotation<AnalystDataSet[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  responseBlocks: Annotation<ResponseBlock[] | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  currentPage: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  dataStatistics: Annotation<AgentDataStatistics | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  threadId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  userId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  faultCodeLookups: Annotation<FaultCodeLookup[]>({
    reducer: (prev, next) => {
      const map = new Map(prev.map(f => [f.code, f]));
      for (const f of next) map.set(f.code, f);
      return Array.from(map.values());
    },
    default: () => [],
  }),

  modelPreset: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "standard",
  }),
});
