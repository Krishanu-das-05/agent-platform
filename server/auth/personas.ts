import { query } from "../db/connection";
import {
  PERSONA_CONFIGS as DOMAIN_PERSONA_CONFIGS,
  VALID_PERSONAS as DOMAIN_VALID_PERSONAS,
  DEFAULT_PERSONA as DOMAIN_DEFAULT_PERSONA,
} from "../domain/factorymind/personas";
import type { PersonaType as DomainPersonaType } from "../domain/factorymind/personas";
import type { PersonaConfig } from "../platform/types/domain-config";

// Re-export domain types for backward compatibility
export type PersonaType = DomainPersonaType;
export const VALID_PERSONAS = DOMAIN_VALID_PERSONAS;
export const DEFAULT_PERSONA = DOMAIN_DEFAULT_PERSONA;
export const PERSONA_CONFIGS = DOMAIN_PERSONA_CONFIGS;
export type { PersonaConfig };

export async function getUserPersona(userId: string): Promise<PersonaType> {
  try {
    const result = await query<{ persona_type: string }>(
      `SELECT persona_type FROM user_personas
       WHERE user_id = $1 AND is_active = true
       ORDER BY assigned_at DESC LIMIT 1`,
      [userId]
    );
    if (result.rows.length > 0 && VALID_PERSONAS.includes(result.rows[0].persona_type as PersonaType)) {
      return result.rows[0].persona_type as PersonaType;
    }
  } catch {
    // Table may not exist yet during startup
  }
  return DEFAULT_PERSONA;
}

export async function setUserPersona(userId: string, persona: PersonaType): Promise<void> {
  if (!VALID_PERSONAS.includes(persona)) {
    throw new Error(`Invalid persona: ${persona}. Valid: ${VALID_PERSONAS.join(", ")}`);
  }

  await query(
    `UPDATE user_personas SET is_active = false WHERE user_id = $1`,
    [userId]
  );

  await query(
    `INSERT INTO user_personas (user_id, persona_type, is_active, assigned_at)
     VALUES ($1, $2, true, NOW())`,
    [userId, persona]
  );
}

export async function getAllUserPersonas(userId: string): Promise<PersonaType[]> {
  try {
    const result = await query<{ persona_type: string }>(
      `SELECT persona_type FROM user_personas WHERE user_id = $1 AND is_active = true`,
      [userId]
    );
    return result.rows
      .map((r) => r.persona_type as PersonaType)
      .filter((p) => VALID_PERSONAS.includes(p));
  } catch {
    return [DEFAULT_PERSONA];
  }
}

export function getPersonaConfig(persona: PersonaType): PersonaConfig {
  return PERSONA_CONFIGS[persona] || PERSONA_CONFIGS[DEFAULT_PERSONA];
}
