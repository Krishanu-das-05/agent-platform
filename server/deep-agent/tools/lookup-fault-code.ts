import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

let faultCodeDb: Record<
  string,
  { error_text: string; full_error: string }
> | null = null;

function loadFaultCodes(): Record<
  string,
  { error_text: string; full_error: string }
> {
  if (!faultCodeDb) {
    const candidates = [
      join(process.cwd(), "server", "data", "fault-codes.json"),
      join(process.cwd(), "dist", "data", "fault-codes.json"),
    ];
    const filePath = candidates.find(existsSync);
    if (!filePath) {
      throw new Error(
        `fault-codes.json not found. Searched:\n${candidates.join("\n")}`,
      );
    }
    faultCodeDb = JSON.parse(readFileSync(filePath, "utf-8"));
  }
  return faultCodeDb!;
}

interface WriterEvent {
  type: string;
  status: string;
  codes?: string[];
  foundCount?: number;
  error?: string;
}

function emitWriter(config: Record<string, unknown>, event: WriterEvent) {
  const writer = config?.writer as ((ev: WriterEvent) => void) | undefined;
  if (typeof writer === "function") {
    writer(event);
  }
}

export const lookupFaultCode = tool(
  async ({ codes }, config): Promise<string> => {
    const runtimeConfig = (config as unknown as Record<string, unknown>) || {};

    emitWriter(runtimeConfig, {
      type: "fault_code_lookup",
      status: "executing",
      codes,
    });

    try {
      const db = loadFaultCodes();
      const result: Record<
        string,
        { error_text: string; full_error: string } | string
      > = {};
      let foundCount = 0;

      for (const code of codes) {
        const entry =
          db[code] || db[code.toUpperCase()] || db[code.toLowerCase()];
        if (entry) {
          result[code] = entry;
          foundCount++;
        } else {
          result[code] = "NOT_FOUND";
        }
      }

      emitWriter(runtimeConfig, {
        type: "fault_code_lookup",
        status: "complete",
        codes,
        foundCount,
      });

      return JSON.stringify(result);
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Fault code lookup failed";
      emitWriter(runtimeConfig, {
        type: "fault_code_lookup",
        status: "error",
        codes,
        error: errorMsg,
      });
      return JSON.stringify({ error: errorMsg });
    }
  },
  {
    name: "lookup_fault_code",
    description:
      "Look up screw fault code definitions from the engineering reference. " +
      "ALWAYS call this tool when SQL query results contain fault_code values. " +
      "Returns the exact error_text and full_error for each code. " +
      "Never rely on memory for fault code meanings — this tool is the only authoritative source.",
    schema: z.object({
      codes: z
        .array(z.string())
        .min(1)
        .describe(
          "Array of fault code strings to look up (e.g. ['P90', 'A01', 'N31'])",
        ),
    }),
  },
);
