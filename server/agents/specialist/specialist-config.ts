import type { AgentSpecialization } from "../../agent-runtime/types";
import type { SpecialistConfig } from "../../platform/types/domain-config";
import { exampleDomainConfig } from "../../domain/example/index";

export type { SpecialistConfig } from "../../platform/types/domain-config";

function getDomainSpecialists(): Record<string, SpecialistConfig> {
  return exampleDomainConfig.specialistConfigs;
}

export function getSpecialistConfig(specialization: AgentSpecialization): SpecialistConfig {
  const specialists = getDomainSpecialists();
  return specialists[specialization] || Object.values(specialists)[0];
}

export function getSpecialistSystemPrompt(config: SpecialistConfig, schemaContext: string): string {
  return [
    config.systemPromptPreamble,
    "",
    schemaContext,
    "",
    config.domainRules,
  ].join("\n");
}

export function getAllSpecializations(): string[] {
  return Object.keys(getDomainSpecialists());
}
