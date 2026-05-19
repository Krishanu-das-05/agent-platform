import type { ExecutionStreamEvent, GraphTimeline } from "./execution-stream";
import type { ExecutionGraphState } from "../planner/planner-types";
import type { SurvivabilityScore } from "../watchers/watcher-types";

export interface ReplayFrame {
  index: number;
  timestamp: string;
  event: ExecutionStreamEvent;
  graphState: ExecutionGraphState | null;
  survivability: SurvivabilityScore | null;
  annotations: string[];
}

export interface ReplaySession {
  id: string;
  graphId: string;
  taskId: string;
  objective: string;
  totalFrames: number;
  currentFrame: number;
  status: "ready" | "playing" | "paused" | "completed";
  speed: number;
  startedAt: string;
}

export class ExecutionReplayEngine {
  private sessions = new Map<string, ReplaySession>();
  private frameCache = new Map<string, ReplayFrame[]>();
  private sessionCounter = 0;

  createSession(timeline: GraphTimeline): ReplaySession {
    const sessionId = `replay-${Date.now()}-${++this.sessionCounter}`;
    const frames = this.buildFrames(timeline);

    const session: ReplaySession = {
      id: sessionId,
      graphId: timeline.graphId,
      taskId: timeline.taskId,
      objective: timeline.objective,
      totalFrames: frames.length,
      currentFrame: 0,
      status: "ready",
      speed: 1,
      startedAt: new Date().toISOString(),
    };

    this.sessions.set(sessionId, session);
    this.frameCache.set(sessionId, frames);
    return session;
  }

  getSession(sessionId: string): ReplaySession | null {
    return this.sessions.get(sessionId) || null;
  }

  getFrame(sessionId: string, index: number): ReplayFrame | null {
    const frames = this.frameCache.get(sessionId);
    if (!frames || index < 0 || index >= frames.length) return null;
    return frames[index];
  }

  getFrameRange(sessionId: string, start: number, end: number): ReplayFrame[] {
    const frames = this.frameCache.get(sessionId);
    if (!frames) return [];
    return frames.slice(Math.max(0, start), Math.min(frames.length, end));
  }

  advanceFrame(sessionId: string): ReplayFrame | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    if (session.currentFrame >= session.totalFrames - 1) {
      session.status = "completed";
      return null;
    }

    session.currentFrame++;
    session.status = "playing";
    return this.getFrame(sessionId, session.currentFrame);
  }

  seekTo(sessionId: string, frameIndex: number): ReplayFrame | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const frames = this.frameCache.get(sessionId);
    if (!frames) return null;

    session.currentFrame = Math.max(0, Math.min(frameIndex, frames.length - 1));
    return frames[session.currentFrame];
  }

  setSpeed(sessionId: string, speed: number): void {
    const session = this.sessions.get(sessionId);
    if (session) session.speed = speed;
  }

  pauseSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) session.status = "paused";
  }

  destroySession(sessionId: string): void {
    this.sessions.delete(sessionId);
    this.frameCache.delete(sessionId);
  }

  getActiveSessions(): ReplaySession[] {
    return [...this.sessions.values()].filter((s) => s.status !== "completed");
  }

  private buildFrames(timeline: GraphTimeline): ReplayFrame[] {
    const frames: ReplayFrame[] = [];
    const events = [...timeline.events].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      const snapshot = this.findClosestSnapshot(timeline, event.timestamp);
      const survivability = this.findClosestSurvivability(timeline, event.timestamp);
      const annotations = this.generateAnnotations(event, snapshot);

      frames.push({
        index: i,
        timestamp: event.timestamp,
        event,
        graphState: snapshot,
        survivability,
        annotations,
      });
    }

    return frames;
  }

  private findClosestSnapshot(timeline: GraphTimeline, timestamp: string): ExecutionGraphState | null {
    const ts = new Date(timestamp).getTime();
    let closest: ExecutionGraphState | null = null;
    let minDiff = Infinity;

    for (const snap of timeline.stateSnapshots) {
      const diff = Math.abs(new Date(snap.timestamp).getTime() - ts);
      if (diff < minDiff) {
        minDiff = diff;
        closest = snap.state;
      }
    }

    return closest;
  }

  private findClosestSurvivability(timeline: GraphTimeline, timestamp: string): SurvivabilityScore | null {
    const ts = new Date(timestamp).getTime();
    let closest: SurvivabilityScore | null = null;
    let minDiff = Infinity;

    for (const entry of timeline.survivabilityHistory) {
      const diff = Math.abs(new Date(entry.timestamp).getTime() - ts);
      if (diff < minDiff) {
        minDiff = diff;
        closest = entry.score;
      }
    }

    return closest;
  }

  private generateAnnotations(event: ExecutionStreamEvent, graphState: ExecutionGraphState | null): string[] {
    const annotations: string[] = [];

    switch (event.type) {
      case "watcher_intervention":
        annotations.push(`Intervention: ${event.data.interventionType} — ${event.data.reason}`);
        break;
      case "policy_violation":
        annotations.push(`Policy violated: ${event.data.reason}`);
        break;
      case "plan_replan_triggered":
        annotations.push("Execution replanned due to failures");
        break;
      case "node_failed":
        annotations.push(`Node failed: ${event.data.toolName || event.data.nodeId}`);
        break;
    }

    if (graphState) {
      const failed = graphState.nodes.filter((n) => n.state === "failed").length;
      if (failed >= 2) {
        annotations.push(`Warning: ${failed} nodes have failed`);
      }
    }

    return annotations;
  }
}

let instance: ExecutionReplayEngine | null = null;

export function getReplayEngine(): ExecutionReplayEngine {
  if (!instance) {
    instance = new ExecutionReplayEngine();
  }
  return instance;
}
