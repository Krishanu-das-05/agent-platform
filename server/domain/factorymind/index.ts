import * as path from "path";
import { fileURLToPath } from "url";
import type { DomainConfig } from "../../platform/types/domain-config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { DATA_SOURCES, CONNECTORS } from "./data-sources";
import { TOOL_DEFINITIONS } from "./tools";
import { SPECIALIST_CONFIGS } from "./specialists";
import { PERSONA_CONFIGS, VALID_PERSONAS, DEFAULT_PERSONA } from "./personas";
import { TIER_MAP_ENTRIES } from "./tier-map";
import { classifyAgent } from "./agent-classifier";

// ---------------------------------------------------------------------------
// FactoryMind Domain Configuration
// ---------------------------------------------------------------------------

export const factoryMindConfig: DomainConfig = {
  name: "factorymind",
  dataSources: DATA_SOURCES,
  connectors: CONNECTORS,
  toolDefinitions: TOOL_DEFINITIONS,
  specialistConfigs: SPECIALIST_CONFIGS,
  personaConfigs: PERSONA_CONFIGS,
  validPersonas: VALID_PERSONAS,
  defaultPersona: DEFAULT_PERSONA,
  tierMap: TIER_MAP_ENTRIES,
  agentClassifier: classifyAgent,
  skillsDirectory: path.join(__dirname, "skills"),
  verticalName: 'manufacturing',
  verticalDescription: 'Mercedes-Benz Hall 46 Production Analytics',
  entityLabel: 'Station',
  entityIdColumn: 'station_id',
};

// Re-export domain pieces for backward compatibility
export { DATA_SOURCES, ALL_TABLES } from "./data-sources";
export { TOOL_DEFINITIONS } from "./tools";
export { SPECIALIST_CONFIGS, getSpecialistSystemPrompt, getAllSpecializations } from "./specialists";
export { PERSONA_CONFIGS, VALID_PERSONAS, DEFAULT_PERSONA } from "./personas";
export type { PersonaType } from "./personas";
export { TIER_MAP, TIER_MAP_ENTRIES } from "./tier-map";
export { classifyAgent } from "./agent-classifier";
