import { useMemo } from "react";
import type {
  SubagentState,
  ActivityEntry,
  ReasoningEntry,
  ToolProgressItem,
  ResearchStep,
} from "@/lib/deep-agent-context";

export type TimelineNodeType =
  | "phase-header"
  | "plan-item"
  | "subagent-section"
  | "tool-step"
  | "supervisor-reasoning"
  | "activity-entry";

export interface TimelineNode {
  id: string;
  type: TimelineNodeType;
  timestamp: number;
  parentId?: string;

  phaseLabel?: string;

  planStep?: ResearchStep & { index: number };

  subagent?: SubagentState;
  subagentActivities?: ActivityEntry[];
  subagentReasoning?: ReasoningEntry[];
  subagentTools?: ToolProgressItem[];

  toolItem?: ToolProgressItem;

  reasoning?: ReasoningEntry;

  activity?: ActivityEntry;
}

export function useInvestigationTimeline(
  researchPlan: ResearchStep[],
  subagents: Map<string, SubagentState>,
  activityLog: ActivityEntry[],
  reasoningEntries: ReasoningEntry[],
  toolProgress: ToolProgressItem[],
): TimelineNode[] {
  return useMemo(() => {
    const nodes: TimelineNode[] = [];
    const allSubagents = Array.from(subagents.entries());

    if (researchPlan.length > 0) {
      const planActivityTs = activityLog
        .filter((a) => a.type === "plan")
        .reduce((min, a) => Math.min(min, a.timestamp), Infinity);
      const earliestEventTs = [
        ...reasoningEntries.filter((e) => !e.isSeparator).map((e) => e.timestamp),
        ...activityLog.map((a) => a.timestamp),
        ...allSubagents.map(([, a]) => a.startedAt),
      ].reduce((min, ts) => Math.min(min, ts), Date.now());
      const planTimestamp = planActivityTs < Infinity
        ? planActivityTs - 1
        : earliestEventTs - 1;

      nodes.push({
        id: "phase-planning",
        type: "phase-header",
        timestamp: planTimestamp,
        phaseLabel: "Planning",
      });

      researchPlan.forEach((step, i) => {
        nodes.push({
          id: `plan-${i}`,
          type: "plan-item",
          timestamp: planTimestamp + i + 1,
          parentId: "phase-planning",
          planStep: { ...step, index: i },
        });
      });
    }

    const delegationEntries = activityLog.filter((a) => a.type === "delegation");
    const hasDelegations = delegationEntries.length > 0 || allSubagents.length > 0;

    if (hasDelegations) {
      const investigationTs = delegationEntries.length > 0
        ? delegationEntries[0].timestamp - 1
        : allSubagents.length > 0
          ? allSubagents[0][1].startedAt - 1
          : Date.now();

      nodes.push({
        id: "phase-investigation",
        type: "phase-header",
        timestamp: investigationTs,
        phaseLabel: "Investigation",
      });
    }

    const assignedToolIds = new Set<string>();
    const assignedActivityIds = new Set<string>();

    allSubagents.forEach(([key, agent]) => {
      const agentActivities = activityLog.filter(
        (a) => a.subagentKey === key
      );
      const agentReasoning = reasoningEntries.filter(
        (e) => e.subagentKey === key && !e.isSeparator
      );
      const agentTools = toolProgress.filter(
        (t) => t.subagentKey === key
      );

      agentTools.forEach((t) => assignedToolIds.add(t.id));
      agentActivities.forEach((a) => assignedActivityIds.add(a.id));

      nodes.push({
        id: `subagent-${key}`,
        type: "subagent-section",
        timestamp: agent.startedAt,
        parentId: "phase-investigation",
        subagent: agent,
        subagentActivities: agentActivities,
        subagentReasoning: agentReasoning,
        subagentTools: agentTools,
      });
    });

    const supervisorReasoning = reasoningEntries.filter(
      (e) => !e.isSeparator && !e.subagentKey
    );

    supervisorReasoning.forEach((entry) => {
      nodes.push({
        id: `supervisor-${entry.id}`,
        type: "supervisor-reasoning",
        timestamp: entry.timestamp,
        reasoning: entry,
      });
    });

    const unassignedTools = toolProgress.filter(
      (t) => !assignedToolIds.has(t.id) && !t.toolName?.startsWith("execute_")
    );
    unassignedTools.forEach((tool) => {
      nodes.push({
        id: `tool-${tool.id}`,
        type: "tool-step",
        timestamp: tool.timestamp,
        toolItem: tool,
      });
    });

    activityLog
      .filter((a) => !assignedActivityIds.has(a.id) && a.type !== "delegation")
      .forEach((entry) => {
        nodes.push({
          id: `activity-${entry.id}`,
          type: "activity-entry",
          timestamp: entry.timestamp,
          activity: entry,
        });
      });

    const allComplete = allSubagents.length > 0 &&
      allSubagents.every(([, a]) => a.status === "complete" || a.status === "error");

    if (allComplete && allSubagents.length > 0) {
      const lastCompletionTs = allSubagents.reduce((max, [key, agent]) => {
        const agentActs = activityLog.filter((a) => a.subagentKey === key);
        const lastActTs = agentActs.length > 0
          ? Math.max(...agentActs.map((a) => a.timestamp))
          : agent.startedAt;
        const agentReasonTs = reasoningEntries
          .filter((e) => e.subagentKey === key && !e.isSeparator)
          .reduce((m, e) => Math.max(m, e.timestamp), 0);
        return Math.max(max, lastActTs, agentReasonTs);
      }, 0);

      const synthReasoning = supervisorReasoning.filter((e) => e.timestamp > lastCompletionTs);
      if (synthReasoning.length > 0) {
        nodes.push({
          id: "phase-synthesis",
          type: "phase-header",
          timestamp: synthReasoning[0].timestamp - 1,
          phaseLabel: "Synthesis",
        });
      }
    }

    nodes.sort((a, b) => a.timestamp - b.timestamp);

    return nodes;
  }, [researchPlan, subagents, activityLog, reasoningEntries, toolProgress]);
}
