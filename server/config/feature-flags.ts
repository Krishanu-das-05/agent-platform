import { query } from "../db/connection";

export interface FeatureFlagSet {
  useNewRuntime: boolean;
  nerveSystemEnabled: boolean;
  missionControlEnabled: boolean;
  workflowBuilderEnabled: boolean;
  insightVaultEnabled: boolean;
}

const DEFAULTS: FeatureFlagSet = {
  useNewRuntime: false,
  nerveSystemEnabled: false,
  missionControlEnabled: false,
  workflowBuilderEnabled: false,
  insightVaultEnabled: false,
};

const FLAG_KEY_MAP: Record<keyof FeatureFlagSet, string> = {
  useNewRuntime: "USE_NEW_RUNTIME",
  nerveSystemEnabled: "NERVE_SYSTEM_ENABLED",
  missionControlEnabled: "MISSION_CONTROL_ENABLED",
  workflowBuilderEnabled: "WORKFLOW_BUILDER_ENABLED",
  insightVaultEnabled: "INSIGHT_VAULT_ENABLED",
};

let cache: { flags: FeatureFlagSet; expiresAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

function envOverride(key: string): boolean | null {
  const val = process.env[key]?.trim().toLowerCase();
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return null;
}

export async function getFeatureFlags(): Promise<FeatureFlagSet> {
  if (cache && Date.now() < cache.expiresAt) {
    return cache.flags;
  }

  const flags = { ...DEFAULTS };

  try {
    const result = await query<{ key: string; value: string }>(
      `SELECT key, value FROM feature_flags`
    );

    const dbMap = new Map(result.rows.map((r) => [r.key, r.value]));

    for (const [prop, envKey] of Object.entries(FLAG_KEY_MAP)) {
      const envVal = envOverride(envKey);
      if (envVal !== null) {
        (flags as Record<string, boolean>)[prop] = envVal;
        continue;
      }
      const dbVal = dbMap.get(envKey);
      if (dbVal !== undefined) {
        (flags as Record<string, boolean>)[prop] = dbVal === "true" || dbVal === "1";
      }
    }
  } catch {
    for (const [prop, envKey] of Object.entries(FLAG_KEY_MAP)) {
      const envVal = envOverride(envKey);
      if (envVal !== null) {
        (flags as Record<string, boolean>)[prop] = envVal;
      }
    }
  }

  cache = { flags, expiresAt: Date.now() + CACHE_TTL_MS };
  return flags;
}

export async function setFeatureFlag(key: string, value: boolean): Promise<void> {
  await query(
    `INSERT INTO feature_flags (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
    [key, String(value)]
  );
  cache = null;
}

export function invalidateFlagCache(): void {
  cache = null;
}
