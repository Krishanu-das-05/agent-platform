import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import type { DomainConfig } from "../types/domain-config";
import { connectorRegistry } from "../connectors/index";
import { createModelWithFallbacks } from "../../deep-agent/config/models";
import { WorkflowValidator, type WorkflowDefinitionCompiled, type ValidationResult } from "./validator";

export interface CompileInput {
  naturalLanguage: string;
  authorPersona?: string;
}

export interface CompileResult {
  definition: WorkflowDefinitionCompiled;
  warnings: string[];
  confidence: number;
  rawLlmOutput?: string;
}

export type LLMCallFn = (systemPrompt: string, userPrompt: string) => Promise<string>;

export class WorkflowCompiler {
  private validator = new WorkflowValidator();
  private llmCallFn: LLMCallFn;

  constructor(
    private domainConfig: DomainConfig,
    llmCallFn?: LLMCallFn
  ) {
    this.llmCallFn = llmCallFn || this.defaultLLMCall.bind(this);
  }

  async compile(input: CompileInput): Promise<CompileResult> {
    const systemPrompt = this.buildSystemPrompt(input.authorPersona);
    const userPrompt = input.naturalLanguage;

    let rawOutput = await this.llmCallFn(systemPrompt, userPrompt);
    let parsed = this.parseResponse(rawOutput);

    if (parsed) {
      const validation = this.validator.validate(parsed);
      if (validation.valid) {
        return {
          definition: parsed,
          warnings: validation.warnings,
          confidence: 0.85,
          rawLlmOutput: rawOutput,
        };
      }

      const retryPrompt = `${userPrompt}\n\nYour previous response had these errors: ${validation.errors.join("; ")}. Fix them.`;
      rawOutput = await this.llmCallFn(systemPrompt, retryPrompt);
      parsed = this.parseResponse(rawOutput);

      if (parsed) {
        const retryValidation = this.validator.validate(parsed);
        if (retryValidation.valid) {
          return {
            definition: parsed,
            warnings: retryValidation.warnings,
            confidence: 0.7,
            rawLlmOutput: rawOutput,
          };
        }

        return {
          definition: parsed,
          warnings: [...retryValidation.errors, ...retryValidation.warnings],
          confidence: 0.3,
          rawLlmOutput: rawOutput,
        };
      }
    }

    return {
      definition: {
        name: "Untitled Workflow",
        description: "",
        trigger_type: "manual",
        trigger_config: {},
        goal_template: input.naturalLanguage,
        notify_personas: [],
        is_active: true,
      },
      warnings: ["Failed to parse LLM output into a valid workflow definition"],
      confidence: 0.1,
      rawLlmOutput: rawOutput,
    };
  }

  private buildSystemPrompt(authorPersona?: string): string {
    const connectors = connectorRegistry.list().map(c => ({
      id: c.id,
      type: c.type,
      name: c.name,
      description: c.description,
    }));

    const personas = this.domainConfig.validPersonas;
    const vertical = this.domainConfig.verticalName || "general";
    const entityLabel = this.domainConfig.entityLabel || "Entity";

    return `You are a workflow compiler. Convert natural language descriptions into structured workflow definitions.

## Available Data Sources
${connectors.map(c => `- ${c.name} (${c.type}): ${c.description}`).join("\n")}

## Available Personas (for notifications)
${personas.join(", ")}

## Domain Context
- Vertical: ${vertical}
- Entity type: ${entityLabel}
${authorPersona ? `- Author persona: ${authorPersona}` : ""}

## Trigger Types

1. **threshold**: fires when a metric crosses a value
   Required trigger_config fields: metric_name (string), sql_query (string - must return a single numeric value), operator (one of: >, <, >=, <=, ==, !=), threshold_value (number), cooldown_minutes (number >= 5)

2. **schedule**: fires on a cron schedule
   Required trigger_config fields: cron_expression (string - 5 field cron syntax), timezone (string, default "Europe/Berlin")

3. **manual**: only fires when user clicks "Run Now"
   trigger_config can be empty: {}

## Output Format (strict JSON only)

{
  "name": "3-6 word title",
  "description": "1-2 sentence description",
  "trigger_type": "threshold" | "schedule" | "manual",
  "trigger_config": { ... trigger-specific fields ... },
  "goal_template": "what the agent investigates when fired - can use {{metric_value}}, {{triggered_at}}, {{entity_ref}} as placeholders",
  "notify_personas": ["persona_name"],
  "is_active": true
}

## Rules
- goal_template must be a specific, actionable investigation question (20-1000 chars)
  BAD: "Analyze the data"
  GOOD: "OEE dropped to {{metric_value}}% this shift. Identify which loss category (availability/performance/quality) drove the drop and which stations contributed most."
- notify_personas must only contain valid persona names from the list above
- cron_expression must be valid 5-field cron syntax
- threshold triggers need a complete, runnable SQL query that returns a single numeric value
- Respond with JSON only — no prose, no markdown fences`;
  }

  private parseResponse(raw: string): WorkflowDefinitionCompiled | null {
    try {
      const cleaned = raw.replace(/```json?\s*/g, "").replace(/```\s*/g, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        name: parsed.name || "",
        description: parsed.description || "",
        trigger_type: parsed.trigger_type || "manual",
        trigger_config: parsed.trigger_config || {},
        goal_template: parsed.goal_template || "",
        notify_personas: Array.isArray(parsed.notify_personas) ? parsed.notify_personas : [],
        is_active: parsed.is_active !== false,
      };
    } catch {
      return null;
    }
  }

  private async defaultLLMCall(systemPrompt: string, userPrompt: string): Promise<string> {
    const model = createModelWithFallbacks("subagent", { modelOverride: "gpt-4.1" });
    const messages = [
      new SystemMessage(systemPrompt),
      new HumanMessage(userPrompt),
    ];
    const response = await model.invoke(messages);
    const content = typeof response.content === "string"
      ? response.content
      : Array.isArray(response.content)
        ? response.content
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("\n")
        : "";
    return content;
  }
}
