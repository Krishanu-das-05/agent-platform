import { CronExpressionParser } from "cron-parser";

export interface WorkflowDefinitionCompiled {
  name: string;
  description: string;
  trigger_type: 'threshold' | 'schedule' | 'manual';
  trigger_config: Record<string, unknown>;
  goal_template: string;
  notify_personas: string[];
  is_active: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_OPERATORS = ['>', '<', '>=', '<=', '==', '!='];

export class WorkflowValidator {
  validate(def: WorkflowDefinitionCompiled): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!def.name || def.name.length < 3 || def.name.length > 100) {
      errors.push("name is required and must be 3-100 characters");
    }

    if (!['threshold', 'schedule', 'manual'].includes(def.trigger_type)) {
      errors.push("trigger_type must be 'threshold', 'schedule', or 'manual'");
    }

    if (def.trigger_type === 'threshold') {
      const cfg = def.trigger_config;
      if (!cfg.sql_query || typeof cfg.sql_query !== 'string') {
        errors.push("threshold trigger requires sql_query (string)");
      }
      if (!cfg.operator || !VALID_OPERATORS.includes(cfg.operator as string)) {
        errors.push(`threshold trigger requires operator (one of: ${VALID_OPERATORS.join(', ')})`);
      }
      if (cfg.threshold_value === undefined || typeof cfg.threshold_value !== 'number') {
        errors.push("threshold trigger requires threshold_value (number)");
      }
      if (cfg.cooldown_minutes === undefined || typeof cfg.cooldown_minutes !== 'number' || cfg.cooldown_minutes < 5) {
        errors.push("threshold trigger requires cooldown_minutes (number >= 5)");
      } else if (cfg.cooldown_minutes < 15) {
        warnings.push("Short cooldown may cause frequent fires");
      }
    }

    if (def.trigger_type === 'schedule') {
      const cfg = def.trigger_config;
      if (!cfg.cron_expression || typeof cfg.cron_expression !== 'string') {
        errors.push("schedule trigger requires cron_expression (string)");
      } else {
        try {
          CronExpressionParser.parse(cfg.cron_expression as string);
        } catch (e) {
          errors.push(`Invalid cron expression: ${e instanceof Error ? e.message : 'parse error'}`);
        }
      }
    }

    if (!def.goal_template || typeof def.goal_template !== 'string') {
      errors.push("goal_template is required (string, 20-1000 chars)");
    } else {
      if (def.goal_template.length < 20) {
        errors.push("goal_template must be at least 20 characters");
      } else if (def.goal_template.length > 1000) {
        errors.push("goal_template must be at most 1000 characters");
      } else if (def.goal_template.length < 50) {
        warnings.push("Goal template may be too vague");
      }
    }

    if (def.notify_personas !== undefined) {
      if (!Array.isArray(def.notify_personas)) {
        errors.push("notify_personas must be an array of strings");
      } else if (def.notify_personas.length === 0) {
        warnings.push("No personas will be notified on completion");
      }
    } else {
      warnings.push("No personas will be notified on completion");
    }

    return { valid: errors.length === 0, errors, warnings };
  }
}
