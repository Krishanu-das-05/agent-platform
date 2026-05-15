import { describe, it, expect, vi } from "vitest";
import { WorkflowCompiler, type LLMCallFn } from "../compiler";
import { WorkflowValidator } from "../validator";
import type { DomainConfig } from "../../types/domain-config";

const mockDomainConfig: DomainConfig = {
  name: "test",
  dataSources: [],
  connectors: [],
  toolDefinitions: [],
  specialistConfigs: {},
  personaConfigs: {},
  validPersonas: ["plant_manager", "quality_engineer", "shift_lead"],
  defaultPersona: "shift_lead",
  tierMap: [],
  verticalName: "manufacturing",
  entityLabel: "Station",
};

describe("WorkflowCompiler", () => {
  it("compiles valid threshold workflow successfully", async () => {
    const validResponse = JSON.stringify({
      name: "OEE Drop Alert",
      description: "Triggers when OEE drops below 85% on any station",
      trigger_type: "threshold",
      trigger_config: {
        metric_name: "oee",
        sql_query: "SELECT AVG(oee) FROM kpi_shift_indicators WHERE shift_date = CURRENT_DATE",
        operator: "<",
        threshold_value: 85,
        cooldown_minutes: 30,
      },
      goal_template: "OEE dropped to {{metric_value}}% this shift. Identify which loss category (availability/performance/quality) drove the drop and which stations contributed most.",
      notify_personas: ["plant_manager"],
      is_active: true,
    });

    const mockLlm: LLMCallFn = vi.fn().mockResolvedValue(validResponse);
    const compiler = new WorkflowCompiler(mockDomainConfig, mockLlm);

    const result = await compiler.compile({
      naturalLanguage: "Alert me when OEE drops below 85%",
    });

    expect(result.confidence).toBeGreaterThan(0.5);
    expect(result.warnings).toHaveLength(0);
    expect(result.definition.name).toBe("OEE Drop Alert");
    expect(result.definition.trigger_type).toBe("threshold");
    expect(result.definition.trigger_config.sql_query).toContain("SELECT");
    expect(result.definition.trigger_config.operator).toBe("<");
    expect(result.definition.trigger_config.threshold_value).toBe(85);
    expect(mockLlm).toHaveBeenCalledTimes(1);
  });

  it("retries and self-heals on invalid LLM output", async () => {
    const invalidResponse = JSON.stringify({
      name: "Weekly Report",
      description: "Generates weekly quality report",
      trigger_type: "schedule",
      trigger_config: {},
      goal_template: "Generate the weekly quality report summarizing NIO rates, top fault codes, and station comparisons.",
      notify_personas: ["quality_engineer"],
      is_active: true,
    });

    const validResponse = JSON.stringify({
      name: "Weekly Report",
      description: "Generates weekly quality report",
      trigger_type: "schedule",
      trigger_config: {
        cron_expression: "0 8 * * 1",
        timezone: "Europe/Berlin",
      },
      goal_template: "Generate the weekly quality report summarizing NIO rates, top fault codes, and station comparisons.",
      notify_personas: ["quality_engineer"],
      is_active: true,
    });

    const mockLlm: LLMCallFn = vi.fn()
      .mockResolvedValueOnce(invalidResponse)
      .mockResolvedValueOnce(validResponse);

    const compiler = new WorkflowCompiler(mockDomainConfig, mockLlm);

    const result = await compiler.compile({
      naturalLanguage: "Every Monday morning at 8am, generate a quality report for the week",
    });

    expect(result.confidence).toBeGreaterThan(0.5);
    expect(result.definition.trigger_config.cron_expression).toBe("0 8 * * 1");
    expect(mockLlm).toHaveBeenCalledTimes(2);
  });

  it("validator catches invalid cron expression", () => {
    const validator = new WorkflowValidator();

    const result = validator.validate({
      name: "Test Workflow",
      description: "Test",
      trigger_type: "schedule",
      trigger_config: {
        cron_expression: "invalid cron garbage",
        timezone: "Europe/Berlin",
      },
      goal_template: "This is a valid goal template that is long enough to pass validation checks.",
      notify_personas: ["plant_manager"],
      is_active: true,
    });

    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.toLowerCase().includes("cron"))).toBe(true);
  });
});
