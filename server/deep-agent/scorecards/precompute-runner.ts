import { getDeepAgent, createFileData } from "../harness/agent";
import { loadSkillFiles, loadSystemSkillFiles } from "../harness/middleware";
import { buildSkillDirectoryListing } from "../context/schema-context";
import { getScorecards } from "./scorecard-scanner";
import {
  extractStructuredResponse,
  extractLastAIContent,
  tryParseStructuredFromContent,
} from "../harness/response-utils";
import { query as dbQuery, markStreamActive, markStreamDone } from "../../db/connection";
import type { ScorecardResponse } from "./scorecard-config";

const PRECOMPUTE_INTERVAL_MS = parseInt(process.env.PRECOMPUTE_INTERVAL_MS || "10800000", 10);
const PRECOMPUTE_ENABLED = process.env.PRECOMPUTE_ENABLED !== "false";
const PRECOMPUTE_TIMEOUT_MS = parseInt(process.env.PRECOMPUTE_TIMEOUT_MS || "600000", 10);
const PRECOMPUTE_INITIAL_DELAY_MS = parseInt(process.env.PRECOMPUTE_INITIAL_DELAY_MS || "30000", 10);
function getScorecardFilter(): string[] {
  return process.env.PRECOMPUTE_SCORECARD_IDS
    ? process.env.PRECOMPUTE_SCORECARD_IDS.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
}

let isRunning = false;
let intervalHandle: ReturnType<typeof setInterval> | null = null;

function extractDataDate(scorecard: ScorecardResponse): string {
  const dateMatch = scorecard.question.match(/\d{4}-\d{2}-\d{2}/);
  if (dateMatch) return dateMatch[0];
  const readableMatch = scorecard.question.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}/i);
  if (readableMatch) return readableMatch[0];
  return new Date().toISOString().slice(0, 10);
}

async function runSingleInvestigation(
  scorecard: ScorecardResponse,
  threadId: string
): Promise<unknown> {
  const agent = await getDeepAgent();
  const { files: userSkillFiles, userSkillMeta } = await loadSkillFiles("system");
  const systemSkillFiles = loadSystemSkillFiles();
  const skillDirectoryContent = buildSkillDirectoryListing(userSkillMeta);

  const files: Record<string, any> = {};
  for (const [path, content] of Object.entries({ ...systemSkillFiles, ...userSkillFiles })) {
    files[path] = createFileData(content);
  }
  files["/context/skills-directory.md"] = createFileData(skillDirectoryContent);

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), PRECOMPUTE_TIMEOUT_MS);

  try {
    const stream = await agent.stream(
      {
        messages: [{ role: "user", content: scorecard.question }],
        ...(Object.keys(files).length > 0 ? { files } : {}),
      },
      {
        configurable: { thread_id: threadId, user_id: "system" },
        context: { userId: "system", _userSkillMeta: userSkillMeta },
        streamMode: ["updates", "messages", "custom"],
        subgraphs: true,
        signal: abortController.signal,
      }
    );

    for await (const _event of stream) {
      if (abortController.signal.aborted) break;
    }

    const finalState = await agent.getState({
      configurable: { thread_id: threadId, user_id: "system" },
    });

    let response = extractStructuredResponse(finalState);
    if (!response) {
      const lastContent = extractLastAIContent(finalState);
      response = tryParseStructuredFromContent(lastContent);
      if (!response && lastContent) {
        response = { summary: lastContent, blocks: null, confidence: "medium", followUpQuestions: [] };
      }
    }

    return response;
  } finally {
    clearTimeout(timeout);
  }
}

async function runPrecompute(): Promise<void> {
  if (isRunning) {
    console.log("[precompute] Skipping — previous cycle still running");
    return;
  }

  isRunning = true;
  const cycleStart = Date.now();
  console.log("[precompute] Starting cycle...");

  try {
    let scorecards = await getScorecards();
    if (scorecards.length === 0) {
      console.log("[precompute] No scorecards to process");
      return;
    }

    const scorecardFilter = getScorecardFilter();
    if (scorecardFilter.length > 0) {
      scorecards = scorecards.filter((sc) => scorecardFilter.includes(sc.id));
      console.log(`[precompute] Filtered to ${scorecards.length} scorecard(s): ${scorecardFilter.join(", ")}`);
    }

    let computed = 0;
    let skipped = 0;
    let failed = 0;

    for (const scorecard of scorecards) {
      const dataDate = extractDataDate(scorecard);
      const threadId = `precompute-${scorecard.id}-${dataDate}`;

      try {
        const existing = await dbQuery<{ status: string; data_date: string }>(
          `SELECT status, data_date FROM precomputed_scorecards
           WHERE scorecard_id = $1 AND data_date = $2`,
          [scorecard.id, dataDate]
        );

        if (existing.rows.length > 0 && existing.rows[0].status === "completed") {
          skipped++;
          continue;
        }

        // Insert a new running row; if one exists for this date (failed/running), update it
        // Previous completed rows with older data_dates are preserved for serving during computation
        await dbQuery(
          `INSERT INTO precomputed_scorecards (scorecard_id, data_date, thread_id, question, response, status, computed_at)
           VALUES ($1, $2, $3, $4, '{}', 'running', NOW())
           ON CONFLICT (scorecard_id, data_date) DO UPDATE SET status = 'running', thread_id = $3, question = $4, computed_at = NOW()`,
          [scorecard.id, dataDate, threadId, scorecard.question]
        );

        console.log(`[precompute] Running investigation for "${scorecard.id}" (date=${dataDate})...`);
        const startTime = Date.now();
        markStreamActive();
        let response: unknown;
        try {
          response = await runSingleInvestigation(scorecard, threadId);
        } finally {
          markStreamDone();
        }
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

        if (response) {
          await dbQuery(
            `UPDATE precomputed_scorecards
             SET response = $1, status = 'completed', error = NULL, computed_at = NOW()
             WHERE scorecard_id = $2 AND data_date = $3`,
            [JSON.stringify(response), scorecard.id, dataDate]
          );
          // Clean up older completed rows for this scorecard (keep only the latest)
          await dbQuery(
            `DELETE FROM precomputed_scorecards
             WHERE scorecard_id = $1 AND data_date != $2 AND status = 'completed'`,
            [scorecard.id, dataDate]
          ).catch(() => { /* best effort cleanup */ });
          computed++;
          console.log(`[precompute] Completed "${scorecard.id}" in ${elapsed}s`);
        } else {
          await dbQuery(
            `UPDATE precomputed_scorecards SET status = 'failed', error = 'No response extracted', computed_at = NOW()
             WHERE scorecard_id = $1 AND data_date = $2`,
            [scorecard.id, dataDate]
          );
          failed++;
          console.warn(`[precompute] No response extracted for "${scorecard.id}" after ${elapsed}s`);
        }
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[precompute] Failed "${scorecard.id}":`, msg);
        try {
          await dbQuery(
            `UPDATE precomputed_scorecards SET status = 'failed', error = $1, computed_at = NOW()
             WHERE scorecard_id = $2 AND data_date = $3`,
            [msg.substring(0, 500), scorecard.id, dataDate]
          );
        } catch { /* best effort */ }
      }
    }

    const totalElapsed = ((Date.now() - cycleStart) / 1000).toFixed(1);
    console.log(`[precompute] Cycle complete in ${totalElapsed}s — computed=${computed}, skipped=${skipped}, failed=${failed}`);
  } catch (err) {
    console.error("[precompute] Cycle failed:", err);
  } finally {
    isRunning = false;
  }
}

export interface PrecomputedResult {
  response: unknown;
  threadId: string;
  question: string;
  computedAt: string;
  dataDate: string;
}

export async function getPrecomputedResult(scorecardId: string): Promise<PrecomputedResult | null> {
  try {
    const result = await dbQuery<{
      response: unknown;
      thread_id: string;
      question: string;
      computed_at: string;
      data_date: string;
    }>(
      `SELECT response, thread_id, question, computed_at, data_date
       FROM precomputed_scorecards
       WHERE scorecard_id = $1 AND status = 'completed'
       ORDER BY computed_at DESC LIMIT 1`,
      [scorecardId]
    );

    if (result.rows.length === 0) return null;

    const row = result.rows[0];
    return {
      response: row.response,
      threadId: row.thread_id,
      question: row.question,
      computedAt: row.computed_at,
      dataDate: row.data_date,
    };
  } catch (err) {
    console.warn(`[precompute] Failed to query precomputed result for "${scorecardId}":`, err);
    return null;
  }
}

export function startPrecomputeScheduler(): void {
  if (!PRECOMPUTE_ENABLED) {
    console.log("[precompute] Disabled via PRECOMPUTE_ENABLED=false");
    return;
  }

  const scorecardFilter = getScorecardFilter();
  const filterNote = scorecardFilter.length > 0 ? `, filter=[${scorecardFilter.join(",")}]` : "";
  console.log(`[precompute] Scheduler starting — interval=${PRECOMPUTE_INTERVAL_MS}ms, initial delay=${PRECOMPUTE_INITIAL_DELAY_MS}ms${filterNote}`);

  setTimeout(() => {
    runPrecompute().catch((err) => console.error("[precompute] Initial run failed:", err));
  }, PRECOMPUTE_INITIAL_DELAY_MS);

  intervalHandle = setInterval(() => {
    runPrecompute().catch((err) => console.error("[precompute] Scheduled run failed:", err));
  }, PRECOMPUTE_INTERVAL_MS);
}

export async function triggerPrecompute(scorecardId: string): Promise<{ status: string; message: string }> {
  const scorecards = await getScorecards();
  const scorecard = scorecards.find((sc) => sc.id === scorecardId);
  if (!scorecard) {
    return { status: "error", message: `Scorecard "${scorecardId}" not found` };
  }

  const dataDate = extractDataDate(scorecard);
  const threadId = `precompute-${scorecardId}-${dataDate}`;

  await dbQuery(
    `DELETE FROM precomputed_scorecards WHERE scorecard_id = $1`,
    [scorecardId]
  );
  console.log(`[precompute] Trigger: cleared existing rows for "${scorecardId}", starting investigation...`);

  await dbQuery(
    `INSERT INTO precomputed_scorecards (scorecard_id, data_date, thread_id, question, response, status, computed_at)
     VALUES ($1, $2, $3, $4, '{}', 'running', NOW())`,
    [scorecardId, dataDate, threadId, scorecard.question]
  );

  markStreamActive();
  runSingleInvestigation(scorecard, threadId)
    .then(async (response) => {
      if (response) {
        await dbQuery(
          `UPDATE precomputed_scorecards SET response = $1, status = 'completed', error = NULL, computed_at = NOW()
           WHERE scorecard_id = $2 AND data_date = $3`,
          [JSON.stringify(response), scorecardId, dataDate]
        );
        console.log(`[precompute] Trigger: completed "${scorecardId}"`);
      } else {
        await dbQuery(
          `UPDATE precomputed_scorecards SET status = 'failed', error = 'No response extracted', computed_at = NOW()
           WHERE scorecard_id = $1 AND data_date = $2`,
          [scorecardId, dataDate]
        );
        console.warn(`[precompute] Trigger: no response for "${scorecardId}"`);
      }
    })
    .catch(async (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[precompute] Trigger: failed "${scorecardId}":`, msg);
      await dbQuery(
        `UPDATE precomputed_scorecards SET status = 'failed', error = $1, computed_at = NOW()
         WHERE scorecard_id = $2 AND data_date = $3`,
        [msg.substring(0, 500), scorecardId, dataDate]
      ).catch(() => {});
    })
    .finally(() => markStreamDone());

  return { status: "started", message: `Investigation triggered for "${scorecardId}" (date=${dataDate}, thread=${threadId})` };
}

export function stopPrecomputeScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
    console.log("[precompute] Scheduler stopped");
  }
}
