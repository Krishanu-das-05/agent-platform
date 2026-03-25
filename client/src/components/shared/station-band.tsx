import { ChevronRight, ArrowRight } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface StationBandProps {
  stations: Array<{
    id: string;
    lostCars: number;
    downtimeMinutes: number;
    severity: number;
    zone?: string;
    topType?: string | null;
  }>;
  selectedStation: string | null;
  onStationSelect: (stationId: string) => void;
  showBreadcrumb?: boolean;
  currentZone?: string | null;
  onZoneClick?: (zoneName: string) => void;
  compact?: boolean;
}

const zones = [
  { name: 'Fondsitze', stations: ['320', '321', '322', '323'], color: 'hsl(200, 70%, 50%)' },
  { name: 'Lehnen', stations: ['324', '325', '326', '327'], color: 'hsl(150, 70%, 50%)' },
  { name: 'Montage', stations: ['328', '329', '330', '331', '332'], color: 'hsl(30, 70%, 50%)' },
  { name: 'Endmontage', stations: ['333', '334', '335', '336'], color: 'hsl(280, 70%, 50%)' },
  { name: 'Prüfung', stations: ['337', '338', '339'], color: 'hsl(340, 70%, 50%)' },
];

function getSeverityColor(severity: number): string {
  if (severity >= 0.7) return 'bg-red-500/30';
  if (severity >= 0.3) return 'bg-amber-500/30';
  if (severity > 0) return 'bg-green-500/30';
  return 'bg-muted';
}

function formatDowntimeHours(minutes: number): string {
  const hours = minutes / 60;
  return `${hours.toFixed(1)}h`;
}

function getZoneForStation(stationId: string): string | null {
  for (const zone of zones) {
    if (zone.stations.includes(stationId)) {
      return zone.name;
    }
  }
  return null;
}

export function StationBand({
  stations,
  selectedStation,
  onStationSelect,
  showBreadcrumb = false,
  currentZone = null,
  onZoneClick,
  compact = false,
}: StationBandProps) {
  const getStationData = (stationId: string) => {
    return stations.find(s => s.id === stationId);
  };

  const selectedZone = selectedStation ? getZoneForStation(selectedStation) : currentZone;

  return (
    <div className="w-full space-y-3" data-testid="station-band">
      {showBreadcrumb && (selectedStation || currentZone) && (
        <nav 
          className="flex items-center gap-1 text-sm"
          data-testid="station-band-breadcrumb"
        >
          <button
            onClick={() => {
              onZoneClick?.(null as unknown as string);
              onStationSelect(null as unknown as string);
            }}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            FW4
          </button>
          
          {selectedZone && (
            <>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
              <button
                onClick={() => {
                  if (selectedStation) {
                    onStationSelect(null as unknown as string);
                  }
                  onZoneClick?.(selectedZone);
                }}
                className={cn(
                  "transition-colors",
                  selectedStation 
                    ? "text-muted-foreground hover:text-foreground" 
                    : "text-foreground font-medium"
                )}
              >
                {selectedZone}
              </button>
            </>
          )}
          
          {selectedStation && (
            <>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
              <span className="text-foreground font-medium">
                Station {selectedStation}
              </span>
            </>
          )}
        </nav>
      )}

      <div className="w-full bg-card border border-border rounded-md overflow-hidden">
        <div className="flex items-stretch">
          {zones.map((zone, zoneIndex) => (
            <div 
              key={zone.name} 
              className={cn(
                "flex-1 flex flex-col",
                zoneIndex < zones.length - 1 && "border-r border-border"
              )}
              data-testid={`station-band-zone-${zone.name}`}
            >
              {!compact && (
                <div 
                  className="px-2 py-1.5 text-xs font-medium text-center border-b border-border"
                  style={{ backgroundColor: `${zone.color}20` }}
                >
                  <button
                    onClick={() => onZoneClick?.(zone.name)}
                    className="hover:underline transition-all"
                  >
                    {zone.name}
                  </button>
                </div>
              )}
              
              <div className={cn(
                "flex items-center justify-center gap-1 p-2",
                compact ? "py-1.5" : "py-2"
              )}>
                {zone.stations.map((stationId, stationIndex) => {
                  const stationData = getStationData(stationId);
                  const severity = stationData?.severity ?? 0;
                  const isSelected = selectedStation === stationId;
                  
                  return (
                    <div key={stationId} className="flex items-center">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            onClick={() => onStationSelect(stationId)}
                            className={cn(
                              "rounded-md hover-elevate transition-all flex flex-col items-center justify-center border border-transparent",
                              getSeverityColor(severity),
                              isSelected && "ring-2 ring-primary border-primary",
                              compact 
                                ? "w-8 h-8 min-w-[2rem]" 
                                : "w-12 h-14 min-w-[3rem]"
                            )}
                            data-testid={`station-band-station-${stationId}`}
                          >
                            <span className={cn(
                              "font-medium",
                              compact ? "text-[10px]" : "text-xs"
                            )}>
                              {stationId.slice(-2)}
                            </span>
                            {!compact && stationData && (
                              <span className="text-[10px] text-muted-foreground mt-0.5">
                                {formatDowntimeHours(stationData.downtimeMinutes)}
                              </span>
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <div className="text-sm">
                            <p className="font-medium">Station {stationId}</p>
                            <p className="text-xs text-muted-foreground">Zone: {zone.name}</p>
                            {stationData && (
                              <>
                                <p className="text-xs text-muted-foreground">
                                  Downtime: {formatDowntimeHours(stationData.downtimeMinutes)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  Lost cars: {Math.round(stationData.lostCars)}
                                </p>
                                {stationData.topType && (
                                  <p className="text-xs text-muted-foreground">
                                    Top issue: {stationData.topType}
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                        </TooltipContent>
                      </Tooltip>
                      
                      {stationIndex < zone.stations.length - 1 && !compact && (
                        <ArrowRight className="h-3 w-3 text-muted-foreground/50 mx-0.5 flex-shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <div className="w-3 h-3 bg-red-500/30 rounded border border-red-500/50" />
          High
        </span>
        <span className="flex items-center gap-1.5">
          <div className="w-3 h-3 bg-amber-500/30 rounded border border-amber-500/50" />
          Medium
        </span>
        <span className="flex items-center gap-1.5">
          <div className="w-3 h-3 bg-green-500/30 rounded border border-green-500/50" />
          Low
        </span>
      </div>
    </div>
  );
}
