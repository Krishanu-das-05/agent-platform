import { WorkflowCompiler } from "../platform/workflow/index";
import { exampleDomainConfig } from "../domain/example/index";
import type { DomainConfig } from "../platform/types/domain-config";

function getActiveDomain(): DomainConfig {
  return exampleDomainConfig;
}

let compiler: WorkflowCompiler | null = null;

export function getWorkflowCompiler(): WorkflowCompiler {
  if (!compiler) {
    compiler = new WorkflowCompiler(getActiveDomain());
  }
  return compiler;
}
