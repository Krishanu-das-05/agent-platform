export function formatValue(
  value: unknown,
  columnHint?: string
): string {
  try {
    if (value === null || value === undefined) return "—";

    const hint = (columnHint ?? "").toLowerCase();
    const num =
      typeof value === "number"
        ? value
        : typeof value === "string" && !isNaN(Number(value))
          ? Number(value)
          : null;

    if (num !== null) {
      const isPct = /oee|rate|pct|percent|availability|utilization|performance|quality|nio/.test(hint);
      if (isPct) {
        return num.toFixed(2) + "%";
      }

      if (/hour|hrs/.test(hint)) {
        return num.toFixed(2) + "h";
      }

      if (/minute|min(?!i)/.test(hint)) {
        return num.toFixed(1) + " min";
      }

      if (Number.isInteger(num) && Math.abs(num) >= 1000) {
        return num.toLocaleString();
      }

      if (Math.abs(num) < 0.01 && num !== 0) {
        return num.toFixed(3);
      }

      if (!Number.isInteger(num)) {
        return num.toFixed(2);
      }

      return num.toString();
    }

    if (
      typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}(T|$)/.test(value)
    ) {
      try {
        return new Date(value).toLocaleDateString("en-GB", {
          month: "short",
          day: "numeric",
        });
      } catch {
        return value;
      }
    }

    return String(value);
  } catch {
    return String(value);
  }
}

export function formatColumnHeader(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\boee\b/gi, "OEE")
    .replace(/\bnio\b/gi, "NIO")
    .replace(/\bkpi\b/gi, "KPI")
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
