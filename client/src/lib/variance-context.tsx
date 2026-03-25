import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

export type BaselineType = "plan" | "yesterday" | "weekday_avg";
export type MetricMode = "cars" | "minutes" | "occurrences";
type FocusType = "type" | "station" | "hour" | "classpath";

export interface Focus {
  type: FocusType;
  value: string;
}

export interface DateRange {
  from: string;
  to: string;
}

interface CompareScope {
  periodA: DateRange | null;
  periodB: DateRange | null;
}

interface CompareReturnState {
  focusType: string | null;
  focusStation: string | null;
  periodA: DateRange | null;
  periodB: DateRange | null;
}

interface AvailableDateRanges {
  kpi: { from: string; to: string } | null;
  downtime: { from: string; to: string } | null;
  recommended: { from: string; to: string };
}

interface CoverageMetrics {
  kpi: { from: string; to: string } | null;
  downtime: { from: string; to: string } | null;
  events: { from: string; to: string } | null;
}

interface FilterState {
  shifts: number[];
  models: string[];
  teams: string[];
  reasonFamilies: string[];
  activeCategory: string | null;
  downtimeTypes: string[];
}

interface VarianceContextType {
  dayA: string | null;
  setDayA: (date: string) => void;
  dayB: string | null;
  setDayB: (date: string) => void;
  baseline: BaselineType;
  setBaseline: (b: BaselineType) => void;
  metricMode: MetricMode;
  setMetricMode: (m: MetricMode) => void;
  filters: FilterState;
  setFilters: (f: FilterState) => void;
  toggleShift: (shift: number) => void;
  toggleDowntimeType: (type: string) => void;
  setActiveCategory: (category: string | null) => void;
  selectedLine: string | null;
  setSelectedLine: (line: string | null) => void;
  unknownShare: number;
  unknownDelta: number;
  compareScope: CompareScope | null;
  setCompareScope: (periodA: DateRange, periodB: DateRange) => void;
  clearCompareScope: () => void;
  focus: Focus | null;
  setFocus: (focus: Focus | null) => void;
  coverage: CoverageMetrics | null;
  isDateInCoverage: (date: string) => boolean;
  selectedDay: string | null;
  setSelectedDay: (day: string | null) => void;
  selectedStation: string | null;
  setSelectedStation: (station: string | null) => void;
  selectedType: string | null;
  setSelectedType: (type: string | null) => void;
  selectedHour: number | null;
  setSelectedHour: (hour: number | null) => void;
  datePreset: string;
  setDatePreset: (preset: string) => void;
  clearAllFilters: () => void;
  hasActiveFilters: boolean;
  compareReturnState: CompareReturnState | null;
  setCompareReturnState: (state: CompareReturnState | null) => void;
  isFromCompare: boolean;
  includePlanned: boolean;
  setIncludePlanned: (include: boolean) => void;
  includeAbnehmer: boolean;
  setIncludeAbnehmer: (include: boolean) => void;
  includeZubringer: boolean;
  setIncludeZubringer: (include: boolean) => void;
  isExplicitDateSelection: boolean;
  setIsExplicitDateSelection: (explicit: boolean) => void;
  pendingCopilotMessage: string | null;
  setPendingCopilotMessage: (msg: string | null) => void;
}

const VarianceContext = createContext<VarianceContextType | null>(null);

export function VarianceProvider({ children }: { children: ReactNode }) {
  
  const [dayA, setDayA] = useState<string | null>(null);
  const [dayB, setDayB] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<BaselineType>("yesterday");
  const [metricMode, setMetricMode] = useState<MetricMode>("cars");
  const [filters, setFilters] = useState<FilterState>({
    shifts: [],
    models: [],
    teams: [],
    reasonFamilies: [],
    activeCategory: null,
    downtimeTypes: [],
  });
  
  const [compareScope, setCompareScopeState] = useState<CompareScope | null>(null);
  const [focus, setFocusState] = useState<Focus | null>(null);
  const [compareReturnState, setCompareReturnState] = useState<CompareReturnState | null>(null);
  
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [datePreset, setDatePreset] = useState<string>("calendar.last7d");
  const [includePlanned, setIncludePlanned] = useState<boolean>(false);
  const [includeAbnehmer, setIncludeAbnehmer] = useState<boolean>(true);
  const [includeZubringer, setIncludeZubringer] = useState<boolean>(true);
  const [isExplicitDateSelection, setIsExplicitDateSelection] = useState<boolean>(false);
  const [pendingCopilotMessage, setPendingCopilotMessage] = useState<string | null>(null);
  
  const toggleShift = (shift: number) => {
    setFilters((prev) => ({
      ...prev,
      shifts: prev.shifts.includes(shift)
        ? prev.shifts.filter((s) => s !== shift)
        : [...prev.shifts, shift],
    }));
  };
  
  const toggleDowntimeType = (type: string) => {
    setFilters((prev) => ({
      ...prev,
      downtimeTypes: prev.downtimeTypes.includes(type)
        ? prev.downtimeTypes.filter((t) => t !== type)
        : [...prev.downtimeTypes, type],
    }));
  };
  
  const setActiveCategory = (category: string | null) => {
    setFilters((prev) => ({
      ...prev,
      activeCategory: category,
    }));
  };
  
  const [selectedLine, setSelectedLine] = useState<string | null>(null);

  const lastRecommendedTo = useRef<string | null>(null);

  const { data: availableRanges } = useQuery<AvailableDateRanges>({
    queryKey: ["/api/date-range"],
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const { data: coverage } = useQuery<CoverageMetrics>({
    queryKey: ["/api/meta/coverage"],
  });

  const isDateInCoverage = useCallback((date: string): boolean => {
    if (!coverage) return true;
    const kpiRange = coverage.kpi;
    const downtimeRange = coverage.downtime;
    if (kpiRange && date >= kpiRange.from && date <= kpiRange.to) return true;
    if (downtimeRange && date >= downtimeRange.from && date <= downtimeRange.to) return true;
    return !kpiRange && !downtimeRange;
  }, [coverage]);

  useEffect(() => {
    if (!availableRanges?.recommended) return;

    const newTo = availableRanges.recommended.to;
    const prevTo = lastRecommendedTo.current;

    if (!dayA) {
      setDayA(newTo);
      setDayB(availableRanges.recommended.from);
      lastRecommendedTo.current = newTo;
    } else if (prevTo && newTo !== prevTo && !isExplicitDateSelection) {
      setDayA(newTo);
      setDayB(availableRanges.recommended.from);
      setDatePreset("calendar.last7d");
      lastRecommendedTo.current = newTo;
    } else {
      lastRecommendedTo.current = newTo;
    }
  }, [dayA, availableRanges, isExplicitDateSelection]);

  const unknownShare = 7;
  const unknownDelta = 2.3;
  
  const setCompareScope = (periodA: DateRange, periodB: DateRange) => {
    setCompareScopeState({ periodA, periodB });
  };
  
  const clearCompareScope = () => {
    setCompareScopeState(null);
  };
  
  const setFocus = (newFocus: Focus | null) => {
    setFocusState(newFocus);
  };

  const clearAllFilters = useCallback(() => {
    setSelectedDay(null);
    setSelectedStation(null);
    setSelectedType(null);
    setSelectedHour(null);
  }, []);

  const hasActiveFilters = !!(selectedDay || selectedStation || selectedType || selectedHour !== null);

  const isFromCompare = compareReturnState !== null;

  return (
    <VarianceContext.Provider
      value={{
        dayA,
        setDayA,
        dayB,
        setDayB,
        baseline,
        setBaseline,
        metricMode,
        setMetricMode,
        filters,
        setFilters,
        toggleShift,
        toggleDowntimeType,
        setActiveCategory,
        selectedLine,
        setSelectedLine,
        unknownShare,
        unknownDelta,
        compareScope,
        setCompareScope,
        clearCompareScope,
        focus,
        setFocus,
        coverage: coverage || null,
        isDateInCoverage,
        selectedDay,
        setSelectedDay,
        selectedStation,
        setSelectedStation,
        selectedType,
        setSelectedType,
        selectedHour,
        setSelectedHour,
        datePreset,
        setDatePreset,
        clearAllFilters,
        hasActiveFilters,
        compareReturnState,
        setCompareReturnState,
        isFromCompare,
        includePlanned,
        setIncludePlanned,
        includeAbnehmer,
        setIncludeAbnehmer,
        includeZubringer,
        setIncludeZubringer,
        isExplicitDateSelection,
        setIsExplicitDateSelection,
        pendingCopilotMessage,
        setPendingCopilotMessage,
      }}
    >
      {children}
    </VarianceContext.Provider>
  );
}

export function useVariance() {
  const context = useContext(VarianceContext);
  if (!context) {
    throw new Error("useVariance must be used within VarianceProvider");
  }
  return context;
}
