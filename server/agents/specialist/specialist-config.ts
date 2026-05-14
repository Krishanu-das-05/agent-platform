
import type { AgentSpecialization } from "../../agent-runtime/types";
import { SPECIALIST_CONFIGS as DOMAIN_SPECIALISTS, getSpecialistSystemPrompt, getAllSpecializations } from "../../domain/factorymind/specialists";
import type { SpecialistConfig } from "../../platform/types/domain-config";

// Re-export the SpecialistConfig type for backward compat
export type { SpecialistConfig } from "../../platform/types/domain-config";

export function getSpecialistConfig(specialization: AgentSpecialization): SpecialistConfig {
  return DOMAIN_SPECIALISTS[specialization] || DOMAIN_SPECIALISTS.kpi_analyst;
}

export { getSpecialistSystemPrompt, getAllSpecializations };


