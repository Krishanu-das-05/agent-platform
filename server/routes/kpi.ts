import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getDateRange, getFilters, getDefaultDateRange } from "./helpers";
import type { DowntimeFilters } from "../storage";

export function registerKpiRoutes(app: Express): void {

  app.get("/api/date-range", async (req, res) => {
    try {
      const ranges = await storage.getAvailableDateRanges();
      res.json(ranges);
    } catch (error) {
      console.error("Error fetching date ranges:", error);
      res.status(500).json({ error: "Failed to fetch date ranges" });
    }
  });

  app.get("/api/meta/coverage", async (req, res) => {
    try {
      const coverage = await storage.getCoverageMetrics();
      res.json(coverage);
    } catch (error) {
      console.error("Error fetching coverage metrics:", error);
      res.status(500).json({ error: "Failed to fetch coverage metrics" });
    }
  });

  app.get("/api/summary", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const summary = await storage.getProductionSummary(filters.dateRange);
      const plantSummary = await storage.getPlantSummary(filters);
      res.json({
        ...summary,
        totalDowntimeMinutes: plantSummary.totalDowntimeMinutes,
        eventCount: plantSummary.eventCount,
      });
    } catch (error) {
      console.error("Error fetching summary:", error);
      res.status(500).json({ error: "Failed to fetch summary" });
    }
  });

  app.get("/api/losses", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const losses = await storage.getLossCategories(dateRange);
      res.json(losses);
    } catch (error) {
      console.error("Error fetching losses:", error);
      res.status(500).json({ error: "Failed to fetch losses" });
    }
  });

  app.get("/api/losses/:category", async (req, res) => {
    try {
      const category = req.params.category as any;
      const dateRange = await getDateRange(req);
      const loss = await storage.getLossCategoryById(category, dateRange);
      res.json(loss);
    } catch (error) {
      console.error("Error fetching loss category:", error);
      res.status(500).json({ error: "Failed to fetch loss category" });
    }
  });

  app.get("/api/trend", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const trend = filters.stations && filters.stations.length > 0
        ? await storage.getTrendDataFiltered(filters)
        : await storage.getTrendData(filters.dateRange);
      res.json(trend);
    } catch (error) {
      console.error("Error fetching trend:", error);
      res.status(500).json({ error: "Failed to fetch trend" });
    }
  });

  app.get("/api/kpi", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const kpi = await storage.getKpiIndicators(dateRange);
      res.json(kpi);
    } catch (error) {
      console.error("Error fetching kpi:", error);
      res.status(500).json({ error: "Failed to fetch kpi" });
    }
  });

  app.get("/api/shift-summaries", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const summaries = await storage.getShiftSummaries(dateRange);
      res.json(summaries);
    } catch (error) {
      console.error("Error fetching shift summaries:", error);
      res.status(500).json({ error: "Failed to fetch shift summaries" });
    }
  });

  app.get("/api/available-shifts", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const shifts = await storage.getAvailableShifts(dateRange);
      res.json(shifts);
    } catch (error) {
      console.error("Error fetching available shifts:", error);
      res.status(500).json({ error: "Failed to fetch available shifts" });
    }
  });

  app.get("/api/calendar/summary", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const summary = await storage.getProductionSummary(filters.dateRange);
      
      if (!summary) {
        res.json({
          actual: 0,
          plan: 0,
          delta: 0,
          availability: 0,
          period: `${filters.dateRange.from} to ${filters.dateRange.to}`
        });
        return;
      }
      
      res.json({
        actual: summary.actual,
        plan: summary.planned,
        delta: summary.delta,
        availability: summary.availability,
        period: summary.period
      });
    } catch (error) {
      console.error("Error fetching calendar summary:", error);
      res.status(500).json({ error: "Failed to fetch calendar summary" });
    }
  });

  app.get("/api/calendar/heatmap", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const heatmap = await storage.getCalendarHeatmap(filters);
      res.json(heatmap);
    } catch (error) {
      console.error("Error fetching calendar heatmap:", error);
      res.status(500).json({ error: "Failed to fetch calendar heatmap" });
    }
  });

  app.get("/api/calendar/story-ladder", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const storyLadder = await storage.getStoryLadder(filters);
      res.json(storyLadder);
    } catch (error) {
      console.error("Error fetching story ladder:", error);
      res.status(500).json({ error: "Failed to fetch story ladder" });
    }
  });

  app.get("/api/context-summary", async (req, res) => {
    try {
      const { from, to, station, stationId, type, shifts, hour, includePlanned, includeAbnehmer, includeZubringer } = req.query;
      const stationParam = stationId || station;
      
      const defaults = (from && to) ? null : await getDefaultDateRange();
      const filters: DowntimeFilters = {
        dateRange: { from: (from as string) || defaults!.from, to: (to as string) || defaults!.to },
        stations: stationParam ? [stationParam as string] : undefined,
        downtimeTypes: type ? [type as string] : undefined,
        shifts: shifts ? (shifts as string).split(",").map(Number) : undefined,
        hours: hour ? [parseInt(hour as string, 10)] : undefined,
        includePlanned: includePlanned === 'true',
        includeAbnehmer: includeAbnehmer !== 'false',
        includeZubringer: includeZubringer !== 'false',
      };
      
      const summary = await storage.getContextSummary(filters);
      res.json(summary);
    } catch (error) {
      console.error("Error fetching context summary:", error);
      res.status(500).json({ error: "Failed to fetch context summary" });
    }
  });
}
