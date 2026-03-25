import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Grid3X3 } from "lucide-react";

interface HeatmapCell {
  lineId: string;
  lineName: string;
  shift: number;
  value: number;
}

interface HeatmapProps {
  data: HeatmapCell[];
  lines: string[];
  shifts: number[];
  title?: string;
  className?: string;
}

export function Heatmap({ data, lines, shifts, title, className }: HeatmapProps) {
  const getValue = (lineId: string, shift: number) => {
    const cell = data.find((d) => d.lineId === lineId && d.shift === shift);
    return cell?.value ?? 0;
  };

  const maxValue = Math.max(...data.map((d) => Math.abs(d.value)), 1);

  const getColor = (value: number) => {
    const intensity = Math.abs(value) / maxValue;
    if (value <= 0) {
      return `rgba(34, 197, 94, ${Math.min(intensity * 0.6, 0.5)})`;
    }
    if (intensity < 0.3) {
      return `rgba(234, 179, 8, ${intensity + 0.15})`;
    }
    return `rgba(239, 68, 68, ${Math.min(intensity * 0.8, 0.7)})`;
  };

  return (
    <Card className={cn("p-4", className)} data-testid="heatmap">
      <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
        <Grid3X3 className="h-4 w-4 text-muted-foreground" />
        {title || "Lines × Shifts"}
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr>
              <th className="text-left py-2 px-1 font-medium text-muted-foreground">Line</th>
              {shifts.map((s) => (
                <th key={s} className="text-center py-2 px-3 font-medium text-muted-foreground">
                  S{s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((lineId) => {
              const lineName = data.find((d) => d.lineId === lineId)?.lineName || lineId;
              return (
                <tr key={lineId}>
                  <td className="py-1.5 px-1 font-medium">{lineName}</td>
                  {shifts.map((shift) => {
                    const value = getValue(lineId, shift);
                    return (
                      <td key={shift} className="p-1">
                        <div
                          className="w-10 h-8 rounded flex items-center justify-center font-medium tabular-nums"
                          style={{ backgroundColor: getColor(value) }}
                          title={`${lineName} Shift ${shift}: ${value} cars`}
                        >
                          {value !== 0 ? value : "-"}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-center gap-4 mt-3 text-[10px] text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-3 rounded" style={{ backgroundColor: "rgba(34, 197, 94, 0.4)" }} />
          <span>Good</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-3 rounded" style={{ backgroundColor: "rgba(234, 179, 8, 0.4)" }} />
          <span>Moderate</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-4 h-3 rounded" style={{ backgroundColor: "rgba(239, 68, 68, 0.6)" }} />
          <span>Critical</span>
        </div>
      </div>
    </Card>
  );
}
