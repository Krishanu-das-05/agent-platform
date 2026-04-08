import {
  Database,
  Search,
  Brain,
  CheckCircle2,
  Loader2,
  AlertCircle,
  TrendingDown,
  Clock,
  Zap,
  BarChart3,
  AlertTriangle,
  Wrench,
  MapPin,
  Tag,
  Calendar,
} from "lucide-react";
import type { ResponseBlock } from "@shared/schema";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  blocks?: ResponseBlock[];
  timestamp: Date;
};

export type ProgressStep = {
  step: string;
  message: string;
  timestamp: Date;
};

export type ProactiveIssue = {
  title: string;
  severity: "critical" | "high" | "medium" | "low";
  metric: string;
  metricLabel: string;
  deviation: string;
  description: string;
  suggestedQuestion: string;
  icon: string;
};

export type SuggestionChip = {
  label: string;
  icon: typeof Zap;
};

export const severityColors: Record<string, string> = {
  critical: "border-red-500/40 bg-red-500/5",
  high: "border-orange-500/40 bg-orange-500/5",
  medium: "border-yellow-500/40 bg-yellow-500/5",
  low: "border-blue-500/40 bg-blue-500/5",
};

export const severityTextColors: Record<string, string> = {
  critical: "text-red-400",
  high: "text-orange-400",
  medium: "text-yellow-400",
  low: "text-blue-400",
};

export function getIssueIcon(icon: string) {
  switch (icon) {
    case "alert_triangle": return AlertTriangle;
    case "trending_down": return TrendingDown;
    case "clock": return Clock;
    case "zap": return Zap;
    case "bar_chart": return BarChart3;
    case "wrench": return Wrench;
    default: return AlertCircle;
  }
}

export function getProgressIcon(step: string) {
  if (step.startsWith("data_analyst_query_")) return Database;
  switch (step) {
    case "load_context": return Database;
    case "router": return Search;
    case "data_analyst": return Database;
    case "synthesizer": return Brain;
    case "response_generator": return CheckCircle2;
    default: return Loader2;
  }
}

let _serverUserId: string | null = null;
let _initDone = false;

export async function initIdentity(): Promise<void> {
  if (_initDone) return;
  try {
    const res = await fetch("/api/auth/me");
    if (res.ok) {
      const data = await res.json();
      if (data.userId && typeof data.userId === "string") {
        _serverUserId = data.userId;
      }
    }
  } catch {
    // Server not reachable or endpoint missing — fall through to localStorage
  }
  _initDone = true;
}

export function getUserId(): string {
  if (_serverUserId) return _serverUserId;
  let userId = localStorage.getItem("copilot_user_id");
  if (!userId) {
    userId = crypto.randomUUID();
    localStorage.setItem("copilot_user_id", userId);
  }
  return userId;
}

export function generateSuggestions(context: {
  selectedDay: string | null;
  selectedStation: string | null;
  selectedType: string | null;
  selectedHour: number | null;
  pathname: string;
}, t: (key: string, options?: Record<string, unknown>) => string): SuggestionChip[] {
  const { selectedDay, selectedStation, selectedType, selectedHour, pathname } = context;
  const chips: SuggestionChip[] = [];

  if (selectedDay && selectedStation) {
    chips.push({ label: t('suggestions.stationDayDowntime', { station: selectedStation, day: selectedDay }), icon: Search });
    chips.push({ label: t('suggestions.stationDayQuality', { station: selectedStation, day: selectedDay }), icon: Wrench });
  } else if (selectedDay) {
    chips.push({ label: t('suggestions.dayDowntime', { day: selectedDay }), icon: Zap });
    chips.push({ label: t('suggestions.dayQuality', { day: selectedDay }), icon: Wrench });
  } else if (selectedStation) {
    chips.push({ label: t('suggestions.stationRecurring', { station: selectedStation }), icon: Search });
    chips.push({ label: t('suggestions.stationScrewRate', { station: selectedStation }), icon: Wrench });
  }

  if (selectedType) {
    chips.push({ label: t('suggestions.drillIntoType', { type: selectedType }), icon: Tag });
  }

  if (selectedHour !== null) {
    chips.push({ label: t('suggestions.hourLosses', { hour: selectedHour }), icon: Clock });
  }

  if (pathname === "/compare") {
    if (chips.length === 0) {
      chips.push({ label: t('suggestions.compareLossTypes'), icon: Zap });
      chips.push({ label: t('suggestions.compareStationsImproved'), icon: MapPin });
    }
  } else if (pathname === "/stations") {
    if (chips.length === 0) {
      chips.push({ label: t('suggestions.stationsAttention'), icon: MapPin });
      chips.push({ label: t('suggestions.stationsWorstQuality'), icon: Wrench });
    }
  } else if (pathname === "/insights") {
    if (chips.length === 0) {
      chips.push({ label: t('suggestions.rootCauseBiggestLoss'), icon: Search });
      chips.push({ label: t('suggestions.qualityDowntimeCorrelation'), icon: Wrench });
    }
  }

  if (chips.length === 0) {
    chips.push({ label: t('suggestions.mostDowntime'), icon: Zap });
    chips.push({ label: t('suggestions.stationsNeedAttention'), icon: MapPin });
    chips.push({ label: t('suggestions.nioRateTrends'), icon: Wrench });
    chips.push({ label: t('suggestions.compareWeeks'), icon: Calendar });
  }

  return chips.slice(0, 4);
}

export function renderInlineMarkdown(text: string): (string | JSX.Element)[] {
  const parts: (string | JSX.Element)[] = [];
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
  let lastIndex = 0;
  let match;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[2]) {
      parts.push(<strong key={keyIdx++} className="font-semibold">{match[2]}</strong>);
    } else if (match[3]) {
      parts.push(<em key={keyIdx++}>{match[3]}</em>);
    } else if (match[4]) {
      parts.push(<code key={keyIdx++} className="px-1 py-0.5 bg-muted rounded text-xs font-mono">{match[4]}</code>);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}

export function renderMarkdown(text: string): JSX.Element {
  const lines = text.split("\n");
  const elements: JSX.Element[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`list-${elements.length}`} className="list-disc pl-4 space-y-1 my-2">
          {listItems.map((item, i) => (
            <li key={i} className="text-sm leading-relaxed">{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith("### ")) {
      flushList();
      elements.push(<h4 key={i} className="font-semibold text-sm mt-3 mb-1">{renderInlineMarkdown(line.slice(4))}</h4>);
    } else if (line.startsWith("## ")) {
      flushList();
      elements.push(<h3 key={i} className="font-semibold text-sm mt-3 mb-1">{renderInlineMarkdown(line.slice(3))}</h3>);
    } else if (line.startsWith("# ")) {
      flushList();
      elements.push(<h2 key={i} className="font-bold text-base mt-3 mb-1">{renderInlineMarkdown(line.slice(2))}</h2>);
    } else if (line.match(/^[-*]\s/)) {
      listItems.push(line.replace(/^[-*]\s/, ""));
    } else if (line.match(/^\d+\.\s/)) {
      listItems.push(line.replace(/^\d+\.\s/, ""));
    } else if (line.trim() === "") {
      flushList();
      if (elements.length > 0) {
        elements.push(<div key={`br-${i}`} className="h-2" />);
      }
    } else {
      flushList();
      elements.push(<p key={i} className="text-sm leading-relaxed">{renderInlineMarkdown(line)}</p>);
    }
  }

  flushList();

  return <div className="space-y-1">{elements}</div>;
}
