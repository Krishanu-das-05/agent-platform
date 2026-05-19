import type { CapabilitySearchResult, CapabilityRecord } from "./capability-types";
import { getCapabilityRegistry } from "./capability-registry";

export interface SearchOptions {
  limit?: number;
  categories?: CapabilityRecord["category"][];
  domain?: string;
  minReliability?: number;
}

export async function searchCapabilities(
  query: string,
  options: SearchOptions = {}
): Promise<CapabilitySearchResult[]> {
  const { limit = 10, categories, domain, minReliability } = options;

  const registry = getCapabilityRegistry();
  const results = await registry.search(query, limit * 2);

  let filtered = results;

  if (categories && categories.length > 0) {
    filtered = filtered.filter((r) => categories.includes(r.capability.category));
  }

  if (domain) {
    filtered = filtered.filter((r) => r.capability.metadata.domain === domain);
  }

  if (minReliability !== undefined) {
    filtered = filtered.filter(
      (r) => (r.capability.metadata.reliabilityScore ?? 1) >= minReliability
    );
  }

  return filtered.slice(0, limit);
}

export function formatCapabilitiesForPrompt(results: CapabilitySearchResult[]): string {
  if (results.length === 0) return "";

  const lines = results.map((r, idx) => {
    const c = r.capability;
    const reliability = c.metadata.reliabilityScore != null
      ? ` (reliability: ${Math.round(c.metadata.reliabilityScore * 100)}%)`
      : "";
    const avgMs = c.metadata.avgExecutionMs
      ? ` (~${c.metadata.avgExecutionMs}ms)`
      : "";
    return `${idx + 1}. **${c.name}** [${c.category}]${reliability}${avgMs}\n   ${c.description}`;
  });

  return `## Available Capabilities\n${lines.join("\n")}`;
}
