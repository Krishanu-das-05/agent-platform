import { query } from "../../db/connection";
import { getConfig } from "../../config";
import { SYSTEM_SKILLS } from "../skills/seed-data";
import { ALL_DOMAIN_TABLES } from "../registry";

let schemaCache: { data: string; expires: number } | null = null;
let statsCache: { data: string; expires: number } | null = null;

const SCHEMA_TTL_MS = 60 * 60 * 1000;
const STATS_TTL_MS = 30 * 60 * 1000;

export async function buildSchemaContext(): Promise<string> {
  if (schemaCache && Date.now() < schemaCache.expires) {
    return schemaCache.data;
  }

  const lines: string[] = ["## Live Database Schema"];

  const schema = getConfig().agentDataSchema;
  const tables = ALL_DOMAIN_TABLES;

  for (const table of tables) {
    try {
      const cols = await query<{
        column_name: string;
        data_type: string;
        is_nullable: string;
      }>(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
        [schema, table]
      );
      lines.push(`\n### ${table}`);
      lines.push("| Column | Type | Nullable |");
      lines.push("|--------|------|----------|");
      for (const col of cols.rows) {
        lines.push(`| ${col.column_name} | ${col.data_type} | ${col.is_nullable} |`);
      }
    } catch {
      lines.push(`\n### ${table}\n_Schema unavailable_`);
    }
  }

  lines.push("\n### Row Counts");
  for (const table of tables) {
    try {
      const countResult = await query<{ count: string }>(
        `SELECT COUNT(*) as count FROM ${schema}.${table}`
      ).catch(() => ({ rows: [{ count: "unavailable" }] }));
      const countVal = countResult.rows[0]?.count;
      const countNum = Number(countVal);
      lines.push(`- ${table}: ${isNaN(countNum) ? "unavailable" : countNum.toLocaleString()} rows`);
    } catch {
      lines.push(`- ${table}: unavailable`);
    }
  }

  const distinctQueries: Array<{ label: string; sql: string }> = [
    { label: "Production Lines (area)", sql: `SELECT DISTINCT area FROM ${schema}.kpi_shift_indicators WHERE area IS NOT NULL ORDER BY area` },
    { label: "Plants (kpi_name)", sql: `SELECT DISTINCT kpi_name FROM ${schema}.kpi_shift_indicators ORDER BY kpi_name` },
    { label: "Shifts (KPI)", sql: `SELECT DISTINCT shift FROM ${schema}.kpi_shift_indicators ORDER BY shift` },
    { label: "Teams", sql: `SELECT DISTINCT team_name FROM ${schema}.kpi_shift_indicators WHERE team_name IS NOT NULL ORDER BY team_name` },
    { label: "Downtime Types", sql: `SELECT DISTINCT downtime_type FROM ${schema}.downtime_events WHERE downtime_type IS NOT NULL ORDER BY downtime_type` },
    { label: "GAE Waterfall", sql: `SELECT DISTINCT gae_waterfall FROM ${schema}.downtime_events WHERE gae_waterfall IS NOT NULL ORDER BY gae_waterfall` },
    { label: "Classification 2 (top 15)", sql: `SELECT classification_2, COUNT(*) as cnt FROM ${schema}.downtime_events WHERE classification_2 IS NOT NULL GROUP BY classification_2 ORDER BY cnt DESC LIMIT 15` },
    { label: "Screw Conclusions", sql: `SELECT DISTINCT conclusion FROM ${schema}.screw_measurements ORDER BY conclusion` },
    { label: "Code Systems", sql: `SELECT DISTINCT code_system FROM ${schema}.screw_measurements WHERE code_system IS NOT NULL ORDER BY code_system` },
    { label: "Top Fault Codes (top 10)", sql: `SELECT fault_code, COUNT(*) as cnt FROM ${schema}.screw_measurements WHERE conclusion = 'NIO' AND fault_code IS NOT NULL GROUP BY fault_code ORDER BY cnt DESC LIMIT 10` },
    { label: "Screw Checkpoints (top 15)", sql: `SELECT checkpoint, COUNT(*) as cnt FROM ${schema}.screw_measurements GROUP BY checkpoint ORDER BY cnt DESC LIMIT 15` },
  ];

  lines.push("\n### DISTINCT Values");
  for (const dq of distinctQueries) {
    try {
      const result = await query<Record<string, unknown>>(dq.sql).catch(() => ({ rows: [] }));
      const values = result.rows.map((r) => {
        const vals = Object.values(r);
        return vals.length > 1 ? `${vals[0]} (${vals[1]})` : String(vals[0]);
      });
      lines.push(`- **${dq.label}**: ${values.join(", ") || "none"}`);
    } catch {
      lines.push(`- **${dq.label}**: unavailable`);
    }
  }

  const dateQueries: Array<{ label: string; sql: string }> = [
    { label: "kpi_shift_indicators", sql: `SELECT MIN(production_day) as min_date, MAX(production_day) as max_date FROM ${schema}.kpi_shift_indicators` },
    { label: "downtime_events", sql: `SELECT MIN(production_day) as min_date, MAX(production_day) as max_date FROM ${schema}.downtime_events` },
    { label: "screw_measurements", sql: `SELECT MIN(measurement_date::date) as min_date, MAX(measurement_date::date) as max_date FROM ${schema}.screw_measurements` },
  ];

  lines.push("\n### Data Boundaries (Date Ranges)");
  for (const dq of dateQueries) {
    try {
      const result = await query<{ min_date: string; max_date: string }>(dq.sql).catch(() => ({ rows: [{ min_date: "unavailable", max_date: "unavailable" }] }));
      const row = result.rows[0];
      lines.push(`- **${dq.label}**: ${row?.min_date || "no data"} to ${row?.max_date || "no data"}`);
    } catch {
      lines.push(`- **${dq.label}**: unavailable`);
    }
  }

  const data = lines.join("\n");
  schemaCache = { data, expires: Date.now() + SCHEMA_TTL_MS };
  console.log(`[deep-agent] Schema context built: ${data.length} chars`);
  return data;
}

export async function buildDataStatistics(): Promise<string> {
  if (statsCache && Date.now() < statsCache.expires) {
    return statsCache.data;
  }

  const lines: string[] = ["## Live Data Statistics"];
  const s = getConfig().agentDataSchema;

  try {
    const latestDates = await Promise.all([
      query<{ max_date: string }>(`SELECT MAX(production_day) as max_date FROM ${s}.kpi_shift_indicators`).catch(() => ({ rows: [{ max_date: "unavailable" }] })),
      query<{ max_date: string }>(`SELECT MAX(production_day) as max_date FROM ${s}.downtime_events`).catch(() => ({ rows: [{ max_date: "unavailable" }] })),
      query<{ max_date: string }>(`SELECT MAX(measurement_date::date) as max_date FROM ${s}.screw_measurements`).catch(() => ({ rows: [{ max_date: "unavailable" }] })),
    ]);
    lines.push(`- Latest KPI date: ${latestDates[0].rows[0]?.max_date || "no data"}`);
    lines.push(`- Latest downtime date: ${latestDates[1].rows[0]?.max_date || "no data"}`);
    lines.push(`- Latest screw date: ${latestDates[2].rows[0]?.max_date || "no data"}`);
  } catch {
    lines.push("- Latest dates: unavailable");
  }

  try {
    const screwLatest = await query<{ max_date: string }>(`SELECT MAX(measurement_date::date) as max_date FROM ${s}.screw_measurements`).catch(() => ({ rows: [{ max_date: "unavailable" }] }));
    lines.push(`- Latest screw measurement date: ${screwLatest.rows[0]?.max_date || "no data"}`);
  } catch {
    lines.push("- Latest screw date: unavailable");
  }

  try {
    const avgDowntime = await query<{ avg_daily_seconds: string }>(
      `SELECT ROUND(AVG(daily_total)::numeric, 1) as avg_daily_seconds FROM (
        SELECT production_day, SUM(downtime_duration) as daily_total
        FROM ${s}.downtime_events WHERE shift_number != 0
          AND production_day >= (SELECT MAX(production_day) FROM ${s}.downtime_events) - INTERVAL '30 days'
        GROUP BY production_day
      ) recent`
    ).catch(() => ({ rows: [{ avg_daily_seconds: "unavailable" }] }));
    lines.push(`- 30-day avg daily downtime: ${avgDowntime.rows[0]?.avg_daily_seconds || "unavailable"} seconds`);
  } catch {
    lines.push("- 30-day avg daily downtime: unavailable");
  }

  try {
    const avgDelta = await query<{ avg_delta: string }>(
      `SELECT ROUND(AVG(CAST(delta AS NUMERIC))::numeric, 1) as avg_delta FROM ${s}.kpi_shift_indicators
       WHERE shift != 0
         AND production_day >= (SELECT MAX(production_day) FROM ${s}.kpi_shift_indicators) - INTERVAL '30 days'`
    ).catch(() => ({ rows: [{ avg_delta: "unavailable" }] }));
    lines.push(`- 30-day avg daily delta (actual-plan): ${avgDelta.rows[0]?.avg_delta || "unavailable"} units`);
  } catch {
    lines.push("- 30-day avg daily delta: unavailable");
  }

  try {
    const dtDist = await query<{ downtime_type: string; pct: string }>(
      `SELECT downtime_type, ROUND(SUM(downtime_duration) * 100.0 / NULLIF((SELECT SUM(downtime_duration) FROM ${s}.downtime_events WHERE shift_number != 0), 0), 1) as pct
       FROM ${s}.downtime_events WHERE shift_number != 0
       GROUP BY downtime_type ORDER BY pct DESC`
    ).catch(() => ({ rows: [] }));
    if (dtDist.rows.length > 0) {
      lines.push("- Downtime type distribution: " + dtDist.rows.map((r) => `${r.downtime_type} ${r.pct}%`).join(", "));
    }
  } catch {}

  try {
    const topClass2 = await query<{ classification_2: string; cnt: string }>(
      `SELECT classification_2, COUNT(*) as cnt FROM ${s}.downtime_events
       WHERE shift_number != 0 AND classification_2 IS NOT NULL
       GROUP BY classification_2 ORDER BY cnt DESC LIMIT 5`
    ).catch(() => ({ rows: [] }));
    if (topClass2.rows.length > 0) {
      lines.push("- Top 5 classification_2: " + topClass2.rows.map((r) => `${r.classification_2} (${r.cnt})`).join(", "));
    }
  } catch {}

  try {
    const screwStats = await query<{ total: string; nio_count: string; nio_rate: string }>(
      `SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE conclusion = 'NIO') as nio_count,
        ROUND(COUNT(*) FILTER (WHERE conclusion = 'NIO') * 100.0 / NULLIF(COUNT(*), 0), 2) as nio_rate
       FROM ${s}.screw_measurements`
    ).catch(() => ({ rows: [{ total: "unavailable", nio_count: "unavailable", nio_rate: "unavailable" }] }));
    const sr = screwStats.rows[0];
    const screwTotal = Number(sr?.total || 0);
    const screwNio = Number(sr?.nio_count || 0);
    lines.push(`- Screw total: ${isNaN(screwTotal) ? "unavailable" : screwTotal.toLocaleString()}, NIO count: ${isNaN(screwNio) ? "unavailable" : screwNio.toLocaleString()}, NIO rate: ${sr?.nio_rate || "unavailable"}%`);
  } catch {
    lines.push("- Screw stats: unavailable");
  }

  try {
    const c2Pop = await query<{ total: string; populated: string; pct: string }>(
      `SELECT COUNT(*) as total, COUNT(classification_2) as populated,
        ROUND(COUNT(classification_2) * 100.0 / NULLIF(COUNT(*), 0), 1) as pct
       FROM ${s}.downtime_events WHERE shift_number != 0`
    ).catch(() => ({ rows: [{ total: "0", populated: "0", pct: "0" }] }));
    const c = c2Pop.rows[0];
    lines.push(`- classification_2 population rate: ${c?.pct || "0"}% (${Number(c?.populated || 0).toLocaleString()} of ${Number(c?.total || 0).toLocaleString()} events)`);
  } catch {}

  const data = lines.join("\n");
  statsCache = { data, expires: Date.now() + STATS_TTL_MS };
  console.log(`[deep-agent] Data statistics built: ${data.length} chars`);
  return data;
}

export function buildSkillDirectoryListing(userSkillMeta?: Array<{ name: string; description: string }>): string {
  const lines: string[] = ["## Available Skills"];
  lines.push("\n### System Skills (always available)");
  for (const skill of SYSTEM_SKILLS) {
    lines.push(`- **${skill.name}** [${skill.domain}]: ${skill.description}`);
  }
  if (userSkillMeta && userSkillMeta.length > 0) {
    lines.push("\n### User Skills");
    for (const skill of userSkillMeta) {
      lines.push(`- **${skill.name}**: ${skill.description}`);
    }
  }
  lines.push("\nUse `read_file` to load any skill's full content when relevant to the investigation.");
  return lines.join("\n");
}

export async function getSchemaContext(): Promise<string> {
  const [schema, stats] = await Promise.all([
    buildSchemaContext(),
    buildDataStatistics(),
  ]);
  return schema + "\n\n" + stats;
}
