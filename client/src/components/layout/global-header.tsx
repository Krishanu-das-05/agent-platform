import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useVariance } from "@/lib/variance-context";
import { useCopilot } from "@/lib/copilot-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Factory, Search, AlertTriangle, ChevronRight, TrendingUp, Sun, Moon, GitCompare, PauseCircle, Package, Truck, Globe, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import { useTranslation } from "react-i18next";
import { AICopilotPanel, AICopilotTrigger } from "../copilot/ai-copilot-panel";

interface GlobalHeaderProps {
  currentPage: "calendar" | "insights" | "stations" | "compare";
}

export function GlobalHeader({ currentPage }: GlobalHeaderProps) {
  const [, navigate] = useLocation();
  const { t } = useTranslation();
  const {
    unknownShare,
    unknownDelta,
    includePlanned,
    setIncludePlanned,
    includeAbnehmer,
    setIncludeAbnehmer,
    includeZubringer,
    setIncludeZubringer,
  } = useVariance();

  const { isPanelOpen, setIsPanelOpen, renderMode } = useCopilot();

  const [searchQuery, setSearchQuery] = useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
  };

  const unknownIsWorse = unknownDelta > 0;

  const unknownStations = [
    { id: 338, share: 3.2, delta: 1.1 },
    { id: 332, share: 2.1, delta: 0.8 },
    { id: 339, share: 1.7, delta: 0.4 },
  ];

  const unknownTrend = [4.2, 4.8, 5.1, 5.5, 6.2, 7.0];

  return (
    <header className="border-b bg-card sticky top-0 z-50">
      <div className="flex items-center h-14 w-full px-4 gap-4">
        <div className="flex items-center justify-between gap-4 flex-1 min-w-0 overflow-hidden">
          <div className="flex items-center gap-4 flex-shrink-0">
            <Link href="/">
              <div className="flex items-center gap-2 cursor-pointer">
                <Factory className="h-5 w-5 text-primary" />
                <span className="font-semibold text-sm">MO360 FactoryMind</span>
              </div>
            </Link>

            <div className="flex items-center bg-muted rounded-lg p-0.5">
              <Link href="/">
                <button
                  className={cn(
                    "px-3 py-1.5 text-xs rounded-md transition-colors",
                    currentPage === "calendar"
                      ? "bg-background shadow-sm font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  data-testid="nav-tab-calendar"
                >
                  {t('nav.calendar')}
                </button>
              </Link>
              
              <Link href="/stations">
                <button
                  className={cn(
                    "px-3 py-1.5 text-xs rounded-md transition-colors",
                    currentPage === "stations"
                      ? "bg-background shadow-sm font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  data-testid="nav-tab-stations"
                >
                  {t('nav.stations')}
                </button>
              </Link>
              <Link href="/compare">
                <button
                  className={cn(
                    "px-3 py-1.5 text-xs rounded-md transition-colors flex items-center gap-1",
                    currentPage === "compare"
                      ? "bg-background shadow-sm font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  data-testid="nav-tab-compare"
                >
                  <GitCompare className="h-3 w-3" />
                  {t('nav.compare')}
                </button>
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setIncludePlanned(!includePlanned)}
              className={cn(
                "px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 border",
                includePlanned
                  ? "bg-primary/10 border-primary/30 text-primary font-medium"
                  : "bg-muted/50 border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              data-testid="toggle-include-planned"
              title={t('header.plannedTooltip')}
            >
              <PauseCircle className="h-3 w-3" />
              {t('header.planned')}
            </button>

            <button
              onClick={() => setIncludeAbnehmer(!includeAbnehmer)}
              className={cn(
                "px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 border",
                includeAbnehmer
                  ? "bg-primary/10 border-primary/30 text-primary font-medium"
                  : "bg-muted/50 border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              data-testid="toggle-include-abnehmer"
              title={t('header.abnehmerTooltip')}
            >
              <Package className="h-3 w-3" />
              Abnehmer
            </button>

            <button
              onClick={() => setIncludeZubringer(!includeZubringer)}
              className={cn(
                "px-2.5 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 border",
                includeZubringer
                  ? "bg-primary/10 border-primary/30 text-primary font-medium"
                  : "bg-muted/50 border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              data-testid="toggle-include-zubringer"
              title={t('header.zubringerTooltip')}
            >
              <Truck className="h-3 w-3" />
              Zubringer
            </button>

            <Popover>
              <PopoverTrigger asChild>
                <button
                  className={cn(
                    "inline-flex items-center h-7 px-3 rounded-md border text-xs font-medium gap-1.5 transition-colors",
                    unknownIsWorse 
                      ? "bg-red-500/10 border-red-500/30 text-red-600 hover:bg-red-500/20" 
                      : "bg-muted border-border text-muted-foreground hover:bg-muted/80"
                  )}
                  data-testid="badge-unknown-share"
                >
                  {unknownIsWorse && <AlertTriangle className="h-3 w-3" />}
                  {t('header.unknown')} {unknownShare}%
                  {unknownDelta !== 0 && (
                    <span className={unknownIsWorse ? "text-red-600" : "text-green-600"}>
                      ({unknownDelta > 0 ? "+" : ""}{unknownDelta}%)
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-72 p-0" align="end">
                <div className="p-3 border-b">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                    <h4 className="font-semibold text-sm">{t('header.unknownLossAnalysis')}</h4>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('header.uncodedEvents', { share: unknownShare })}
                  </p>
                </div>
                
                <div className="p-3 border-b">
                  <p className="text-xs text-muted-foreground mb-2">{t('header.sevenDayTrend')}</p>
                  <div className="flex items-end gap-1 h-8">
                    {unknownTrend.map((val, i) => (
                      <div
                        key={i}
                        className={cn(
                          "flex-1 rounded-sm",
                          i === unknownTrend.length - 1 ? "bg-red-500" : "bg-red-500/40"
                        )}
                        style={{ height: `${(val / 7) * 100}%` }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 mt-1">
                    <TrendingUp className="h-3 w-3 text-red-500" />
                    <span className="text-xs text-red-500 font-medium">{t('header.trendIncrease')}</span>
                  </div>
                </div>

                <div className="p-3 space-y-2">
                  <p className="text-xs text-muted-foreground">{t('header.topUnknownStations')}</p>
                  {unknownStations.map((station) => (
                    <div
                      key={station.id}
                      className="flex items-center justify-between p-2 rounded bg-muted/50 hover:bg-muted cursor-pointer"
                      onClick={() => navigate(`/stations?highlight=${station.id}`)}
                      data-testid={`unknown-station-${station.id}`}
                    >
                      <span className="font-mono text-xs font-medium">ST {station.id}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{station.share}%</span>
                        <span className="text-xs text-red-500">+{station.delta}%</span>
                        <ChevronRight className="h-3 w-3 text-muted-foreground" />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-3 border-t bg-muted/30">
                  <p className="text-[10px] text-muted-foreground text-center">
                    {t('header.unknownTechDebt')}
                  </p>
                </div>
              </PopoverContent>
            </Popover>

            <form onSubmit={handleSearch} className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="search"
                placeholder={t('header.searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-7 w-48 h-7 text-xs"
                data-testid="input-search"
              />
            </form>
            {renderMode === "panel" && (
              <AICopilotTrigger onClick={() => setIsPanelOpen(true)} />
            )}
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <div className="border-l border-border pl-3 flex-shrink-0 flex items-center h-6">
          <img
            src="/logo.svg"
            alt="AIH MO Hub"
            className="h-7 dark:brightness-100 brightness-0 opacity-70 dark:opacity-100"
            data-testid="img-logo"
          />
        </div>
      </div>
      <AICopilotPanel />
    </header>
  );
}

function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language?.startsWith('de') ? 'de' : 'en';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-testid="button-language-switcher"
        >
          <Globe className="h-4 w-4" />
          <span className="sr-only">{t('header.language')}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => i18n.changeLanguage('en')}
          data-testid="menu-item-lang-en"
        >
          <span className="flex-1">English</span>
          {currentLang === 'en' && <Check className="h-4 w-4 ml-2" />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => i18n.changeLanguage('de')}
          data-testid="menu-item-lang-de"
        >
          <span className="flex-1">Deutsch</span>
          {currentLang === 'de' && <Check className="h-4 w-4 ml-2" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="h-7 w-7"
      data-testid="button-theme-toggle"
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
      <span className="sr-only">{t('header.toggleTheme')}</span>
    </Button>
  );
}
