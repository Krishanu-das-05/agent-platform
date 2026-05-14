import { EventEmitter } from "events";
import type {
  ActionTier,
  ApprovalDecision,
  RuntimeResult,
} from "../types/runtime-types";

// ---------------------------------------------------------------------------
// RuntimeEvent — Typed discriminated union
// ---------------------------------------------------------------------------

export type RuntimeEvent =
  | { type: "task_started"; taskId: string; objective: string; agentId: string }
  | { type: "reasoning"; iteration: number; plan: string; toolsAvailable: string[] }
  | { type: "tool_selected"; toolName: string; reason: string; tier: ActionTier }
  | { type: "gate_blocked"; toolName: string; reason: string }
  | { type: "gate_escalated"; toolName: string; approvalRequired: { id: string; tier: ActionTier; reason: string } }
  | { type: "tool_executing"; toolName: string; input: unknown }
  | { type: "tool_executed"; toolName: string; rowCount: number; durationMs: number; success: boolean }
  | { type: "observation"; summary: string; confidence: number; iteration: number }
  | { type: "iteration_complete"; iteration: number; confidence: number }
  | { type: "checkpoint_offer"; partialFindings: string[]; elapsed: number }
  | { type: "subagent_spawned"; agentId: string; specialization: string; objective: string }
  | { type: "subagent_done"; agentId: string; findingsCount: number; durationMs: number }
  | { type: "task_done"; result: RuntimeResult }
  | { type: "task_failed"; error: string; lastIteration: number }
  | { type: "task_paused"; reason: string; approvalId?: string }
  | { type: "task_resumed"; approvalDecision: ApprovalDecision };

// ---------------------------------------------------------------------------
// RuntimeEventEmitter — Typed wrapper over EventEmitter
// ---------------------------------------------------------------------------

export class RuntimeEventEmitter {
  private emitter = new EventEmitter();
  private taskId: string;
  private buffer: RuntimeEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly DEBOUNCE_MS = 100;

  constructor(taskId: string) {
    this.taskId = taskId;
    this.emitter.setMaxListeners(50);
  }

  emit(event: RuntimeEvent): void {
    this.buffer.push(event);
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), this.DEBOUNCE_MS);
    }
  }

  emitImmediate(event: RuntimeEvent): void {
    this.emitter.emit("event", event);
    this.emitter.emit("event_batch", [event]);
  }

  private flush(): void {
    this.flushTimer = null;
    if (this.buffer.length === 0) return;
    const batch = this.buffer.splice(0);
    for (const event of batch) {
      this.emitter.emit("event", event);
    }
    this.emitter.emit("event_batch", batch);
  }

  onEvent(listener: (event: RuntimeEvent) => void): void {
    this.emitter.on("event", listener);
  }

  onBatch(listener: (events: RuntimeEvent[]) => void): void {
    this.emitter.on("event_batch", listener);
  }

  removeAllListeners(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flush();
    }
    this.emitter.removeAllListeners();
  }

  getTaskId(): string {
    return this.taskId;
  }
}

// ---------------------------------------------------------------------------
// Global Mission Control Broadcaster
// ---------------------------------------------------------------------------

const globalEmitter = new EventEmitter();
globalEmitter.setMaxListeners(100);

let missionControlBuffer: RuntimeEvent[] = [];
let missionControlFlushTimer: ReturnType<typeof setTimeout> | null = null;
const MC_DEBOUNCE_MS = 100;

export function broadcastToMissionControl(event: RuntimeEvent): void {
  missionControlBuffer.push(event);
  if (!missionControlFlushTimer) {
    missionControlFlushTimer = setTimeout(() => {
      missionControlFlushTimer = null;
      if (missionControlBuffer.length === 0) return;
      const batch = missionControlBuffer.splice(0);
      globalEmitter.emit("mc_batch", batch);
    }, MC_DEBOUNCE_MS);
  }
}

export function onMissionControlBatch(listener: (events: RuntimeEvent[]) => void): void {
  globalEmitter.on("mc_batch", listener);
}

export function offMissionControlBatch(listener: (events: RuntimeEvent[]) => void): void {
  globalEmitter.off("mc_batch", listener);
}
