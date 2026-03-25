export const DOWNTIME_TYPE_COLORS: Record<string, string> = {
  "Organisation": "hsl(47, 100%, 48%)",
  "Technik": "hsl(0, 72%, 51%)",
  "Kleinausfall": "hsl(210, 100%, 42%)",
  "Qualität": "hsl(171, 100%, 35%)",
  "Materialversorgung": "hsl(150, 60%, 40%)",
  "Unbekannt": "hsl(220, 70%, 55%)",
  "StillstandGesteuert": "hsl(282, 68%, 47%)",
};

export function getDowntimeColor(name: string): string {
  return DOWNTIME_TYPE_COLORS[name] || `hsl(${Math.abs(name.charCodeAt(0) * 7) % 360}, 60%, 50%)`;
}
