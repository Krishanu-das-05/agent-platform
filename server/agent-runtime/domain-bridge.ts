import { exampleDomainConfig } from "../domain/example/index";
import type { DomainConfig } from "../platform/types/domain-config";

function getActiveDomainConfig(): DomainConfig {
  const domain = process.env.ACTIVE_DOMAIN || "example";
  // Add additional domain imports here when creating new domains
  return exampleDomainConfig;
}

export function getActiveDomainClassifier(): (objective: string) => string {
  const config = getActiveDomainConfig();
  return config.agentClassifier || (() => "orchestrator");
}
