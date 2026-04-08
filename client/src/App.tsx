import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/lib/theme";
import { VarianceProvider, useVariance } from "@/lib/variance-context";
import { CopilotProvider, useCopilot } from "@/lib/copilot-context";
import { DeepAgentProvider } from "@/lib/deep-agent-context";
import { initIdentity } from "@/lib/copilot-utils";
import { GlobalHeader } from "@/components/layout/global-header";
import { PageLayout } from "@/components/layout/page-layout";
import CalendarView from "@/pages/calendar-view";
import StationsView from "@/pages/stations-view";
import InsightsView from "@/pages/insights-view";
import CompareView from "@/pages/compare-view";
import NotFound from "@/pages/not-found";
import { useEffect } from "react";

// Initialize identity resolution before React renders
// In production (Databricks/Azure), fetches real user from proxy headers
// In local dev, falls through to localStorage UUID
initIdentity();

function RenderModeSync() {
  const [location] = useLocation();
  const { setRenderMode } = useCopilot();

  useEffect(() => {
    setRenderMode(location === "/" ? "inline" : "panel");
  }, [location, setRenderMode]);

  return null;
}

function AppContent() {
  const { selectedDay, selectedStation, selectedType } = useVariance();
  const [location] = useLocation();

  const getCurrentPage = (): "calendar" | "insights" | "stations" | "compare" => {
    if (location.startsWith("/insights")) return "insights";
    if (location.startsWith("/stations")) return "stations";
    if (location.startsWith("/compare")) return "compare";
    return "calendar";
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <RenderModeSync />
      <GlobalHeader currentPage={getCurrentPage()} />
      <PageLayout
        selectedDay={selectedDay}
        selectedStation={selectedStation}
        selectedType={selectedType}
        currentPage={getCurrentPage()}
      >
        <Switch>
          <Route path="/" component={CalendarView} />
          <Route path="/stations" component={StationsView} />
          <Route path="/insights" component={InsightsView} />
          <Route path="/compare" component={CompareView} />
          <Route component={NotFound} />
        </Switch>
      </PageLayout>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <VarianceProvider>
            <CopilotProvider>
              <DeepAgentProvider>
                <Toaster />
                <AppContent />
              </DeepAgentProvider>
            </CopilotProvider>
          </VarianceProvider>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
