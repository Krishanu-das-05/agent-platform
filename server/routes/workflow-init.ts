import { WorkflowCompiler } from "../platform/workflow/index";
import { factoryMindConfig } from "../domain/factorymind/index";
import { salesAnalyticsConfig } from "../domain/sales-analytics/index";
import type { DomainConfig } from "../platform/types/domain-config";

function getActiveDomain(): DomainConfig {
  const domain = process.env.ACTIVE_DOMAIN || "factorymind";
  if (domain === "sales-analytics") return salesAnalyticsConfig;
  return factoryMindConfig;
}

let compiler: WorkflowCompiler | null = null;

export function getWorkflowCompiler(): WorkflowCompiler {
  if (!compiler) {
    compiler = new WorkflowCompiler(getActiveDomain());
  }
  return compiler;
}
