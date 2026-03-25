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

export const lookupFaultCodeTool = tool(
  async ({ codes }): Promise<string> => {
    const db = loadFaultCodes();
    const result: Record<
      string,
      { error_text: string; full_error: string } | string
    > = {};
    for (const code of codes) {
      const entry =
        db[code] || db[code.toUpperCase()] || db[code.toLowerCase()];
      result[code] = entry || "NOT_FOUND";
    }
    return JSON.stringify(result);
  },
  {
    name: "lookup_fault_code",
    description:
      "Look up screw fault code definitions from the engineering reference CSV. " +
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

