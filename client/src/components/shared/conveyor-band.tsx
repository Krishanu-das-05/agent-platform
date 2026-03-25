import { useMemo } from "react";
import { FW4_ZONES, FW4_STATIONS } from "@/lib/band-layout";
import { cn } from "@/lib/utils";
import { ArrowRight } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface StationDelta {
  id: number;
  name: string;
  delta: number;
  direction: "worse" | "better" | "unchanged";
  topReason: string;
  intensity: number;
}

interface ConveyorBandProps {
  stationDeltas: StationDelta[];
  selectedStation: number | null;
  onStationSelect: (id: number) => void;
  onStationDrill: (id: number) => void;
  metricUnit: string;
  activeReason?: string | null;
}

export function ConveyorBand({
  stationDeltas,
  selectedStation,
  onStationSelect,
  onStationDrill,
  metricUnit,
  activeReason,
}: ConveyorBandProps) {
  const stationMap = useMemo(() => {
    const map = new Map<number, StationDelta>();
    stationDeltas.forEach(s => map.set(s.id, s));
    return map;
  }, [stationDeltas]);

  const filteredStations = useMemo(() => {
    if (!activeReason) return stationDeltas;
    return stationDeltas.filter(s => 
      s.topReason.toLowerCase().includes(activeReason.toLowerCase().split(" ")[0])
    );
  }, [stationDeltas, activeReason]);

  const filteredIds = useMemo(() => new Set(filteredStations.map(s => s.id)), [filteredStations]);

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5 mb-3 text-[10px] text-muted-foreground">
        <span className="font-medium uppercase tracking-wide">Material flow</span>
        <ArrowRight className="h-3 w-3" />
        <span>ST 320</span>
        <div className="flex-1 h-px bg-border" />
        <span>ST 339</span>
      </div>
      
      <div className="relative bg-card border rounded-xl p-4 overflow-x-auto">
        <div 
          className="absolute top-1/2 left-4 right-4 h-1 bg-gradient-to-r from-muted via-border to-muted rounded-full -translate-y-1/2"
          style={{ zIndex: 0 }}
        />
        
        <div className="relative flex items-center justify-between gap-1" style={{ zIndex: 1 }}>
          {FW4_ZONES.map((zone, zoneIdx) => (
            <div key={zone.name} className="flex items-center">
              <div className="flex flex-col items-center">
                <div 
                  className="text-[8px] font-semibold mb-1 px-1.5 py-0.5 rounded-full whitespace-nowrap"
                  style={{ 
                    backgroundColor: `${zone.color}15`,
                    color: zone.color 
                  }}
                >
                  {zone.name}
                </div>
                
                <div className="flex items-center gap-0.5">
                  {zone.stations.map((stationNum) => {
                    const stationData = stationMap.get(stationNum);
                    const stationLayout = FW4_STATIONS.find(s => s.number === stationNum);
                    const isSelected = selectedStation === stationNum;
                    const isFiltered = activeReason ? filteredIds.has(stationNum) : true;
                    
                    const hasChange = stationData && stationData.direction !== "unchanged";
                    const intensity = stationData?.intensity || 0;
                    
                    let bgStyle = {};
                    let borderClass = "border-muted/40";
                    let textColorClass = "text-muted-foreground/60";
                    
                    if (stationData && hasChange) {
                      if (stationData.direction === "worse") {
                        const alpha = Math.max(0.2, Math.min(0.7, intensity * 0.7 + 0.2));
                        bgStyle = { backgroundColor: `rgba(239, 68, 68, ${alpha})` };
                        borderClass = "border-red-500/70";
                        textColorClass = "text-red-50";
                      } else if (stationData.direction === "better") {
                        const alpha = Math.max(0.2, Math.min(0.7, intensity * 0.7 + 0.2));
                        bgStyle = { backgroundColor: `rgba(34, 197, 94, ${alpha})` };
                        borderClass = "border-green-500/70";
                        textColorClass = "text-green-50";
                      }
                    }

                    return (
                      <Tooltip key={stationNum}>
                        <TooltipTrigger asChild>
                          <button
                            onClick={() => onStationSelect(stationNum)}
                            onDoubleClick={() => onStationDrill(stationNum)}
                            style={hasChange ? bgStyle : undefined}
                            className={cn(
                              "relative flex flex-col items-center justify-center w-10 h-12 rounded-md transition-all",
                              "border cursor-pointer",
                              !hasChange && "bg-muted/20",
                              borderClass,
                              isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                              !isFiltered && "opacity-30",
                              hasChange && "hover:scale-105 hover:shadow-md"
                            )}
                            data-testid={`conveyor-station-${stationNum}`}
                          >
                            <span className={cn(
                              "font-mono text-[10px] font-bold leading-none",
                              hasChange ? textColorClass : "text-foreground/60"
                            )}>
                              {stationNum}
                            </span>
                            {hasChange && stationData ? (
                              <span className={cn(
                                "font-mono text-[9px] font-bold mt-0.5",
                                stationData.direction === "worse" ? "text-red-100" : "text-green-100"
                              )}>
                                {stationData.delta > 0 ? "+" : ""}{stationData.delta}
                              </span>
                            ) : (
                              <span className="text-[8px] text-muted-foreground/40 mt-0.5">—</span>
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="text-xs max-w-[180px]">
                          <div className="space-y-1">
                            <p className="font-semibold">ST {stationNum}</p>
                            <p className="text-muted-foreground">{stationLayout?.name}</p>
                            {stationData && hasChange ? (
                              <>
                                <p className={stationData.delta < 0 ? "text-red-400 font-semibold" : "text-green-400 font-semibold"}>
                                  Δ {stationData.delta > 0 ? "+" : ""}{stationData.delta} {metricUnit}
                                </p>
                                <p className="text-muted-foreground text-[10px]">Top: {stationData.topReason}</p>
                              </>
                            ) : (
                              <p className="text-muted-foreground text-[10px]">No significant change</p>
                            )}
                            <p className="text-[9px] text-muted-foreground/60 pt-1 border-t border-border/50">
                              Click to select · Double-click to drill
                            </p>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
              
              {zoneIdx < FW4_ZONES.length - 1 && (
                <div className="flex items-center px-0.5 self-stretch">
                  <div className="w-px h-8 bg-border/60 mx-0.5" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between mt-3 px-1">
        <div className="flex items-center gap-4 text-[10px]">
          <span className="flex items-center gap-1.5">
            <div className="w-4 h-3 rounded bg-red-500/50 border border-red-500/70" />
            <span className="text-muted-foreground">Worse</span>
          </span>
          <span className="flex items-center gap-1.5">
            <div className="w-4 h-3 rounded bg-green-500/50 border border-green-500/70" />
            <span className="text-muted-foreground">Better</span>
          </span>
          <span className="flex items-center gap-1.5">
            <div className="w-4 h-3 rounded bg-muted/20 border border-muted/40" />
            <span className="text-muted-foreground">Unchanged</span>
          </span>
        </div>
        <span className="text-[10px] text-muted-foreground/70">
          Color intensity = magnitude of change
        </span>
      </div>
    </div>
  );
}
