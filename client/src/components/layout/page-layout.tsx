import { type ReactNode } from "react";
import { ContextPanel } from "../shared/context-panel";
import { useVariance } from "@/lib/variance-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { CopilotInline } from "@/components/copilot/copilot-inline";
import { CalendarDataSidebar } from "@/components/calendar/calendar-data-sidebar";
import { useTranslation } from "react-i18next";

type PageType = "calendar" | "insights" | "stations" | "compare";

interface PageLayoutProps {
  children: ReactNode;
  selectedDay?: string | null;
  selectedStation?: string | null;
  selectedType?: string | null;
  currentPage?: PageType;
}

export function FilterIndicator() {
  const { t } = useTranslation();
  const {
    selectedType,
    selectedStation,
    selectedHour,
    selectedDay,
    setSelectedType,
    setSelectedStation,
    setSelectedHour,
    setSelectedDay,
    clearAllFilters,
    hasActiveFilters,
  } = useVariance();

  if (!hasActiveFilters) return null;

  const filterCount = [selectedType, selectedStation, selectedHour !== null, selectedDay].filter(Boolean).length;

  return (
    <div className="flex items-center gap-2 mb-4 flex-wrap px-6 py-2 bg-muted/30 border-b border-border" data-testid="filter-indicator">
      <span className="text-xs text-muted-foreground">{t('filters.filters')}</span>
      
      {selectedDay && (
        <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-day">
          {t('filters.day')} {selectedDay}
          <button 
            onClick={() => setSelectedDay(null)} 
            className="ml-0.5 hover:text-foreground"
            data-testid="button-clear-day"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      
      {selectedType && (
        <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-type">
          {t('filters.type')} {selectedType.length > 20 ? selectedType.slice(0, 20) + '...' : selectedType}
          <button 
            onClick={() => setSelectedType(null)} 
            className="ml-0.5 hover:text-foreground"
            data-testid="button-clear-type"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      
      {selectedStation && (
        <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-station">
          {t('filters.station')} {selectedStation}
          <button 
            onClick={() => setSelectedStation(null)} 
            className="ml-0.5 hover:text-foreground"
            data-testid="button-clear-station"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      
      {selectedHour !== null && (
        <Badge variant="secondary" className="flex items-center gap-1 text-xs" data-testid="filter-chip-hour">
          {t('filters.hour')} {selectedHour.toString().padStart(2, '0')}:00
          <button 
            onClick={() => setSelectedHour(null)} 
            className="ml-0.5 hover:text-foreground"
            data-testid="button-clear-hour"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      
      {filterCount > 1 && (
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={clearAllFilters} 
          className="text-xs h-6 px-2"
          data-testid="button-clear-all-filters"
        >
          {t('filters.clearAll')}
        </Button>
      )}
    </div>
  );
}

export function PageLayout({ children, selectedDay, selectedStation, selectedType, currentPage = "calendar" }: PageLayoutProps) {
  const { dayA, dayB, selectedHour, isExplicitDateSelection, isFromCompare } = useVariance();
  
  const isCalendar = currentPage === "calendar";
  const hideContextPanel = currentPage === "compare" || currentPage === "insights";
  const panelMode: "calendar" | "stations" = currentPage === "stations" ? "stations" : "calendar";
  
  if (isCalendar) {
    return (
      <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)]" data-testid="page-layout">
        <div className="flex-1 flex flex-col overflow-hidden" data-testid="main-content">
          <FilterIndicator />
          <div className="flex-1 flex flex-col overflow-y-auto scrollbar-hidden">
            {children}
            <div className="flex-1 min-h-0 border-t border-border">
              <CopilotInline />
            </div>
          </div>
        </div>
        <div className="w-full lg:w-[380px] xl:w-[420px] shrink-0 h-full border-t lg:border-t-0 border-l border-border" data-testid="calendar-sidebar-wrapper">
          <CalendarDataSidebar
            selectedDay={selectedDay}
            dateFrom={dayB || dayA}
            dateTo={dayA}
            isExplicitDateSelection={isExplicitDateSelection}
            isFromCompare={isFromCompare}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)]" data-testid="page-layout">
      <div className={hideContextPanel ? "flex-1 overflow-y-auto" : "flex-1 overflow-y-auto"} data-testid="main-content">
        {children}
      </div>
      {!hideContextPanel && (
        <div className="w-full lg:w-[380px] xl:w-[420px] shrink-0 h-full border-t lg:border-t-0 border-l border-border" data-testid="context-panel-wrapper">
          <ContextPanel
            selectedDay={selectedDay}
            selectedStation={selectedStation}
            selectedType={selectedType}
            selectedHour={selectedHour}
            dateFrom={dayB || dayA}
            dateTo={dayA}
            mode={panelMode}
            isExplicitDateSelection={isExplicitDateSelection}
            isFromCompare={isFromCompare}
          />
        </div>
      )}
    </div>
  );
}
