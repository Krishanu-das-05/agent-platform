import { z } from "zod";

export const userContextSchema = z.object({
  userId: z.string(),
  selectedDay: z.string().optional(),
  selectedStation: z.string().optional(),
  selectedType: z.string().optional(),
  selectedHour: z.number().optional(),
  currentPage: z.string().optional(),
  language: z.string().optional(),
  reasoningEffort: z.enum(["low", "medium", "high"]).optional(),
  _userSkillMeta: z.array(z.object({ name: z.string(), description: z.string() })).optional(),
});

export type UserContext = z.infer<typeof userContextSchema>;

export interface SqlProgressEvent {
  type: "sql_progress";
  status: "executing" | "complete" | "error";
  query: string;
  rowCount?: number;
  totalCount?: number;
  truncated?: boolean;
  error?: string;
}

export interface SkillLoadedEvent {
  type: "skill_loaded";
  skillName: string;
  domain: string;
}

export interface FindingsReadyEvent {
  type: "findings_ready";
  subagent: string;
  findingCount: number;
  path: string;
}

export type DeepAgentCustomEvent =
  | SqlProgressEvent
  | SkillLoadedEvent
  | FindingsReadyEvent;
