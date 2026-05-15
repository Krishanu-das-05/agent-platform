import type { TaskType, TaskConfig, ActionTier } from "../types/runtime-types";

// ---------------------------------------------------------------------------
// Per-task-type configuration
// ---------------------------------------------------------------------------

const TASK_CONFIGS: Record<TaskType, TaskConfig> = {
  conversational_query: {
    maxIterations: 12,
    timeoutMs: 120_000,
    maxTier: 0 as ActionTier,
    confidenceThreshold: 0.85,
    checkpointOfferThreshold: 0.40,
    checkpointOfferAfterIterations: 8,
  },
  deep_investigation: {
    maxIterations: 20,
    timeoutMs: 300_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.85,
    checkpointOfferThreshold: 0.40,
    checkpointOfferAfterIterations: 10,
  },
  subagent_investigation: {
    maxIterations: 6,
    timeoutMs: 120_000,
    maxTier: 0 as ActionTier,
    confidenceThreshold: 0.75,
    checkpointOfferThreshold: 0.50,
    checkpointOfferAfterIterations: 5,
  },
  background_monitor: {
    maxIterations: 15,
    timeoutMs: 240_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.80,
    checkpointOfferThreshold: 0.35,
    checkpointOfferAfterIterations: 10,
  },
  scorecard_precompute: {
    maxIterations: 12,
    timeoutMs: 180_000,
    maxTier: 0 as ActionTier,
    confidenceThreshold: 0.75,
    checkpointOfferThreshold: 0.30,
    checkpointOfferAfterIterations: 8,
  },
  workflow_execution: {
    maxIterations: 20,
    timeoutMs: 300_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.85,
    checkpointOfferThreshold: 0.40,
    checkpointOfferAfterIterations: 12,
  },
  case_file_build: {
    maxIterations: 15,
    timeoutMs: 240_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.80,
    checkpointOfferThreshold: 0.40,
    checkpointOfferAfterIterations: 10,
  },
  skill_synthesis: {
    maxIterations: 10,
    timeoutMs: 120_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.70,
    checkpointOfferThreshold: 0.30,
    checkpointOfferAfterIterations: 7,
  },
  shift_report_generation: {
    maxIterations: 10,
    timeoutMs: 180_000,
    maxTier: 1 as ActionTier,
    confidenceThreshold: 0.75,
    checkpointOfferThreshold: 0.35,
    checkpointOfferAfterIterations: 7,
  },
};

export function getTaskConfig(taskType: TaskType): TaskConfig {
  return TASK_CONFIGS[taskType] || TASK_CONFIGS.deep_investigation;
}

export function getMaxIterations(taskType: TaskType): number {
  return getTaskConfig(taskType).maxIterations;
}

export function getTimeoutMs(taskType: TaskType): number {
  return getTaskConfig(taskType).timeoutMs;
}
