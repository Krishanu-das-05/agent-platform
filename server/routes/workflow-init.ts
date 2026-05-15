import { WorkflowCompiler } from "../platform/workflow/index";
import { factoryMindConfig } from "../domain/factorymind/index";

let compiler: WorkflowCompiler | null = null;

export function getWorkflowCompiler(): WorkflowCompiler {
  if (!compiler) {
    compiler = new WorkflowCompiler(factoryMindConfig);
  }
  return compiler;
}
