export const ZONE_MAPPING: Record<string, string> = {
  "NO_STATION": "Unassigned",
  "320": "Fondsitze", "321": "Fondsitze", "322": "Fondsitze", "323": "Fondsitze",
  "324": "Lehnen", "325": "Lehnen", "326": "Lehnen", "327": "Lehnen",
  "328": "Montage", "329": "Montage", "330": "Montage", "331": "Montage", "332": "Montage",
  "333": "Endmontage", "334": "Endmontage", "335": "Endmontage", "336": "Endmontage",
  "337": "Prüfung", "338": "Prüfung", "339": "Prüfung",
  "340": "Verpackung", "341": "Verpackung", "342": "Verpackung"
};

export function formatDateShort(dateStr: string, locale: string = "en-US"): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function formatDateRange(from: string, to: string, locale: string = "en-US"): string {
  if (from === to) return formatDateShort(from, locale);
  return `${formatDateShort(from, locale)} - ${formatDateShort(to, locale)}`;
}
