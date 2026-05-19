import { v4 as uuidv4 } from "uuid";
import type {
  RuntimeState,
  RuntimeResult,
  TaskType,
  ToolCall,
  ToolResult,
  UserContext,
  ModelPreset,
  GateDecision,
  ApprovalDecision,
  Finding,
} from "../types/runtime-types";
import { Scratchpad } from "./scratchpad";
import { RuntimeEventEmitter, broadcastToMissionControl } from "./event-emitter";
import type { RuntimeEvent } from "./event-emitter";
import { getToolRegistry } from "./tool-registry";
import { getToolExecutor } from "./tool-executor";
import { updateConfidence, shouldTerminate, shouldOfferCheckpoint } from "./confidence";
import { getTaskConfig } from "./task-config";
import { searchCapabilities, formatCapabilitiesForPrompt } from "../capabilities/capability-search";
import { createPlanner } from "../planner/planner";
import type { ExecutionPlan } from "../planner/planner-types";

// ---------------------------------------------------------------------------
// AgentRuntime — Core ReAct Loop Implementation
// ---------------------------------------------------------------------------

export interface RuntimeConfig {
  taskType: TaskType;
  objective: string;
  userId: string;
  threadId: string;
  agentId: string;
  modelPreset: ModelPreset;
  userContext?: UserContext;
  parentTaskId?: string;
}

export interface GovernanceGateInterface {
  preToolUse(toolCall: ToolCall, state: RuntimeState): Promise<GateDecision>;
  postToolUse(toolCall: ToolCall, result: ToolResult, state: RuntimeState): Promise<void>;
}

export interface LLMInterface {
  reason(
    objective: string,
    scratchpadContext: string,
    availableTools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>,
    userContext?: UserContext
  ): Promise<{ plan: string; toolCall: ToolCall | null }>;

  composeResponse(
    objective: string,
    findings: Finding[],
    scratchpadContext: string
  ): Promise<{ summary: string; blocks: unknown[] | null; followUpQuestions?: string[] }>;
}

export interface StatePersister {
  persist(state: RuntimeState, scratchpad: Scratchpad): Promise<void>;
}

export class AgentRuntime {
  private state: RuntimeState;
  private scratchpad: Scratchpad;
  private eventEmitter: RuntimeEventEmitter;
  private governanceGate: GovernanceGateInterface | null;
  private llm: LLMInterface;
  private config: ReturnType<typeof getTaskConfig>;
  private statePersister: StatePersister | null = null;

  private pendingApprovalResolver: ((decision: ApprovalDecision) => void) | null = null;
  private abortController: AbortController;
  private checkpointOffered = false;
  private delegationCount = 0;

  constructor(
    runtimeConfig: RuntimeConfig,
    llm: LLMInterface,
    governanceGate?: GovernanceGateInterface,
    statePersister?: StatePersister
  ) {
    const taskId = uuidv4();
    const taskConfig = getTaskConfig(runtimeConfig.taskType);

    this.state = {
      taskId,
      taskType: runtimeConfig.taskType,
      objective: runtimeConfig.objective,
      iteration: 0,
      maxIterations: taskConfig.maxIterations,
      status: "running",
      confidence: 0,
      startedAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      agentId: runtimeConfig.agentId,
      userId: runtimeConfig.userId,
      threadId: runtimeConfig.threadId,
      parentTaskId: runtimeConfig.parentTaskId,
      modelPreset: runtimeConfig.modelPreset,
    };

    this.scratchpad = new Scratchpad();
    this.eventEmitter = new RuntimeEventEmitter(taskId);
    this.governanceGate = governanceGate || null;
    this.llm = llm;
    this.config = taskConfig;
    this.statePersister = statePersister || null;
    this.abortController = new AbortController();
  }

  getState(): RuntimeState {
    return { ...this.state };
  }

  getEventEmitter(): RuntimeEventEmitter {
    return this.eventEmitter;
  }

  getTaskId(): string {
    return this.state.taskId;
  }

  async run(): Promise<RuntimeResult> {
    const startMs = Date.now();

    this.emit({ type: "task_started", taskId: this.state.taskId, objective: this.state.objective, agentId: this.state.agentId });

    try {
      await this.persistState();

      // Capability-aware planning: retrieve relevant capabilities and inject as context
      try {
        const capResults = await searchCapabilities(this.state.objective, { limit: 6 });
        if (capResults.length > 0) {
          const capContext = formatCapabilitiesForPrompt(capResults);
          this.scratchpad.addObservation(capContext);
        }
      } catch {}

      while (this.shouldContinue()) {
        if (this.abortController.signal.aborted) {
          this.state.status = "cancelled";
          break;
        }

        // REASON
        const scratchpadContext = this.scratchpad.toReasoningContext();
        const tools = await getToolRegistry().retrieveRelevant(
          `${this.state.objective}\n${scratchpadContext.substring(0, 500)}`,
          this.state.agentId,
          8
        );

        const toolSchemas = tools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        }));

        const { plan, toolCall } = await this.llm.reason(
          this.state.objective,
          scratchpadContext,
          toolSchemas
        );

        this.scratchpad.addPlan(plan);
        this.emit({
          type: "reasoning",
          iteration: this.state.iteration,
          plan,
          toolsAvailable: tools.map((t) => t.name),
        });

        // SELECT TOOL — if null, model decided it's done
        if (!toolCall) {
          break;
        }

        this.emit({ type: "tool_selected", toolName: toolCall.name, reason: plan, tier: 0 });

        // GOVERNANCE PRE-CHECK
        if (this.governanceGate) {
          const gateResult = await this.governanceGate.preToolUse(toolCall, this.state);

          if (gateResult.action === "block") {
            this.emit({ type: "gate_blocked", toolName: toolCall.name, reason: gateResult.reason || "Blocked by governance" });
            this.scratchpad.addObservation(
              `BLOCKED: Tool "${toolCall.name}" was blocked by governance: ${gateResult.reason}. Choose a different approach.`
            );
            this.state.iteration++;
            continue;
          }

          if (gateResult.action === "escalate") {
            this.emit({
              type: "gate_escalated",
              toolName: toolCall.name,
              approvalRequired: { id: gateResult.approvalId!, tier: gateResult.tier, reason: gateResult.reason || "Requires approval" },
            });

            this.state.status = "waiting_approval";
            await this.persistState();

            const approval = await this.waitForApproval();
            this.emit({ type: "task_resumed", approvalDecision: approval });
            this.state.status = "running";

            if (approval.decision === "reject") {
              this.scratchpad.addObservation(
                `REJECTED: Tool "${toolCall.name}" was rejected by human: ${approval.reason || "No reason given"}. Choose a different approach.`
              );
              this.state.iteration++;
              continue;
            }
          }
        }

        // ACT — enforce delegation budget
        if ((toolCall.name === "delegate" || toolCall.name === "delegate_parallel") && this.delegationCount >= 2) {
          this.scratchpad.addObservation(
            "SYNTHESIS REQUIRED: You have used your delegation budget (2 calls). " +
            "You must now synthesize a final answer from the specialist results you have received. " +
            "Do not call delegate or delegate_parallel again."
          );
          this.state.iteration++;
          continue;
        }

        this.emit({ type: "tool_executing", toolName: toolCall.name, input: toolCall.input });
        this.scratchpad.addToolCall(toolCall.name, JSON.stringify(toolCall.input).substring(0, 500));

        if (toolCall.name === "delegate" || toolCall.name === "delegate_parallel") {
          this.delegationCount++;
        }

        const result = await getToolExecutor().execute(toolCall);

        this.emit({
          type: "tool_executed",
          toolName: toolCall.name,
          rowCount: result.rowCount || 0,
          durationMs: result.durationMs,
          success: result.success,
        });

        // GOVERNANCE POST-CHECK
        if (this.governanceGate) {
          await this.governanceGate.postToolUse(toolCall, result, this.state);
        }

        // OBSERVE
        const observation = this.buildObservation(toolCall, result);
        this.scratchpad.addObservation(observation, toolCall.name, result.rowCount);

        if (!result.success || result.rowCount === 0) {
          const deadEndCheck = this.scratchpad.trackDeadEnd(
            `${toolCall.name}: ${JSON.stringify(toolCall.input).substring(0, 100)}`
          );
          if (deadEndCheck.hint) {
            this.scratchpad.addObservation(`SYSTEM HINT: ${deadEndCheck.hint}`);
          }
        }

        // Update confidence
        this.state.confidence = updateConfidence(this.scratchpad);
        this.state.iteration++;
        this.state.lastActivityAt = new Date().toISOString();

        this.emit({
          type: "observation",
          summary: observation.substring(0, 200),
          confidence: this.state.confidence,
          iteration: this.state.iteration,
        });
        this.emit({ type: "iteration_complete", iteration: this.state.iteration, confidence: this.state.confidence });

        // Checkpoint offer
        if (!this.checkpointOffered && shouldOfferCheckpoint(this.state.confidence, this.state.iteration)) {
          this.checkpointOffered = true;
          const partialFindings = this.scratchpad.extractFindings().map((f) => f.content);
          this.emit({ type: "checkpoint_offer", partialFindings, elapsed: Date.now() - startMs });
        }

        // Persist state periodically
        if (this.state.iteration % 5 === 0) {
          await this.persistState();
        }
      }

      // COMPOSE RESULT
      const result = await this.composeResult(startMs);
      this.state.status = result.status === "done" ? "done" : "failed";
      await this.persistState();
      this.emit({ type: "task_done", result });
      return result;

    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.state.status = "failed";
      await this.persistState();
      this.emit({ type: "task_failed", error, lastIteration: this.state.iteration });

      return {
        taskId: this.state.taskId,
        status: "failed",
        summary: `Task failed: ${error}`,
        blocks: null,
        confidence: this.state.confidence,
        totalIterations: this.state.iteration,
        durationMs: Date.now() - startMs,
        findings: this.scratchpad.extractFindings(),
      };
    } finally {
      this.eventEmitter.removeAllListeners();
    }
  }

  cancel(): void {
    this.abortController.abort();
    this.state.status = "cancelled";
  }

  async resumeTask(approval: ApprovalDecision): Promise<void> {
    if (this.pendingApprovalResolver) {
      this.state.status = "running";
      this.pendingApprovalResolver(approval);
      this.pendingApprovalResolver = null;
    }
  }

  // -------------------------------------------------------------------------
  // Private methods
  // -------------------------------------------------------------------------

  private shouldContinue(): boolean {
    if (this.state.status !== "running") return false;
    return !shouldTerminate(this.state.confidence, this.state.iteration, this.state.maxIterations);
  }

  private buildObservation(toolCall: ToolCall, result: ToolResult): string {
    if (!result.success) {
      return `ERROR from ${toolCall.name}: ${result.error || "Unknown error"}. Consider retrying with different parameters or a different tool.`;
    }

    if (result.type === "sql_result") {
      if (result.rowCount === 0) {
        return `${toolCall.name} returned 0 rows. The query may need different filters, date range, or table. Verify your assumptions.`;
      }
      const fullData = typeof result.data === "string" ? result.data : JSON.stringify(result.data);
      return `${toolCall.name} returned ${result.rowCount} rows (${result.durationMs}ms). Data: ${fullData}`;
    }

    if (result.type === "lookup_result") {
      return `${toolCall.name} lookup result: ${JSON.stringify(result.data)}`;
    }

    return `${toolCall.name} completed successfully: ${JSON.stringify(result.data)}`;
  }

  private async composeResult(startMs: number): Promise<RuntimeResult> {
    const findings = this.scratchpad.extractFindings();
    const scratchpadContext = this.scratchpad.toReasoningContext();

    try {
      const response = await this.llm.composeResponse(
        this.state.objective,
        findings,
        scratchpadContext
      );

      return {
        taskId: this.state.taskId,
        status: "done",
        summary: response.summary,
        blocks: response.blocks as any,
        confidence: this.state.confidence,
        totalIterations: this.state.iteration,
        durationMs: Date.now() - startMs,
        findings,
        followUpQuestions: response.followUpQuestions,
      };
    } catch {
      return {
        taskId: this.state.taskId,
        status: "done",
        summary: findings.length > 0
          ? findings.map((f) => f.content).join("\n\n")
          : "Analysis completed but response composition failed.",
        blocks: null,
        confidence: this.state.confidence,
        totalIterations: this.state.iteration,
        durationMs: Date.now() - startMs,
        findings,
      };
    }
  }

  private waitForApproval(): Promise<ApprovalDecision> {
    return new Promise((resolve) => {
      this.pendingApprovalResolver = resolve;
    });
  }

  private emit(event: RuntimeEvent): void {
    this.eventEmitter.emit(event);
    broadcastToMissionControl(event);
  }

  private async persistState(): Promise<void> {
    if (this.statePersister) {
      await this.statePersister.persist(this.state, this.scratchpad);
    }
  }
}
