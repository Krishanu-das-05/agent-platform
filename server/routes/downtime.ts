import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getDateRange, getFilters } from "./helpers";
import type { OeeCategory } from "@shared/schema";

export function registerDowntimeRoutes(app: Express): void {

  app.get("/api/downtime", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const breakdown = await storage.getDowntimeBreakdown(filters);
      res.json(breakdown);
    } catch (error) {
      console.error("Error fetching downtime:", error);
      res.status(500).json({ error: "Failed to fetch downtime" });
    }
  });

  app.get("/api/downtime-breakdown", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const date = req.query.date as string | undefined;
      const viewMode = (req.query.viewMode as "daily" | "hourly") || "daily";
      const breakdown = await storage.getDowntimeBreakdown(filters, date, viewMode);
      res.json(breakdown);
    } catch (error) {
      console.error("Error fetching downtime breakdown:", error);
      res.status(500).json({ error: "Failed to fetch downtime breakdown" });
    }
  });

  app.get("/api/downtime-events", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const shifts = req.query.shifts ? (req.query.shifts as string).split(",").map(Number) : undefined;
      const stations = req.query.stations ? (req.query.stations as string).split(",") : undefined;
      const downtimeTypes = req.query.types ? (req.query.types as string).split(",") : undefined;
      const classification2 = req.query.class2 ? (req.query.class2 as string).split(",") : undefined;
      const classification3 = req.query.class3 ? (req.query.class3 as string).split(",") : undefined;
      const classification4 = req.query.class4 ? (req.query.class4 as string).split(",") : undefined;
      const includePlanned = req.query.includePlanned === 'true';
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
      
      let events = await storage.getDowntimeEvents({
        dateRange,
        shifts,
        stations,
        downtimeTypes,
        classification2,
        classification3,
        classification4,
        includePlanned,
      });
      
      if (limit && limit > 0) {
        events = events
          .sort((a, b) => new Date(b.downtimeStartDatetime).getTime() - new Date(a.downtimeStartDatetime).getTime())
          .slice(0, limit);
      }
      
      res.json(events);
    } catch (error) {
      console.error("Error fetching downtime events:", error);
      res.status(500).json({ error: "Failed to fetch downtime events" });
    }
  });

  app.get("/api/downtime-types", async (req, res) => {
    try {
      const types = await storage.getDowntimeTypes();
      res.json(types);
    } catch (error) {
      console.error("Error fetching downtime types:", error);
      res.status(500).json({ error: "Failed to fetch downtime types" });
    }
  });

  app.get("/api/events", async (req, res) => {
    try {
      const category = req.query.category as OeeCategory | undefined;
      const dateRange = await getDateRange(req);
      const events = await storage.getTimelineEvents(category || null, dateRange);
      res.json(events);
    } catch (error) {
      console.error("Error fetching events:", error);
      res.status(500).json({ error: "Failed to fetch events" });
    }
  });

  app.get("/api/events/station/:stationId", async (req, res) => {
    try {
      const stationId = decodeURIComponent(req.params.stationId);
      const dateRange = await getDateRange(req);
      const events = await storage.getStationEvents(stationId, dateRange);
      res.json(events);
    } catch (error) {
      console.error("Error fetching station events:", error);
      res.status(500).json({ error: "Failed to fetch station events" });
    }
  });

  app.get("/api/reason-tree", async (req, res) => {
    try {
      const dayA = req.query.dayA as string;
      const dayB = req.query.dayB as string;
      const shifts = req.query.shifts ? (req.query.shifts as string).split(",").map(Number) : undefined;
      const stations = req.query.stations ? (req.query.stations as string).split(",") : undefined;
      
      if (!dayA || !dayB) {
        res.status(400).json({ error: "dayA and dayB are required" });
        return;
      }
      
      const tree = await storage.getReasonTree(dayA, dayB, { shifts, stations });
      res.json(tree);
    } catch (error) {
      console.error("Error fetching reason tree:", error);
      res.status(500).json({ error: "Failed to fetch reason tree" });
    }
  });

  app.get("/api/classification-breakdown", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const parentType = req.query.parentType as string;
      const level = parseInt(req.query.level as string, 10) as 1 | 2 | 3;
      
      const ancestors = {
        downtimeType: req.query.downtimeType as string | undefined,
        classification2: req.query.classification2 as string | undefined,
        classification3: req.query.classification3 as string | undefined,
      };
      
      if (!parentType) {
        res.status(400).json({ error: "parentType is required" });
        return;
      }
      
      if (![1, 2, 3].includes(level)) {
        res.status(400).json({ error: "level must be 1, 2, or 3" });
        return;
      }
      
      const breakdown = await storage.getClassificationBreakdown(filters, parentType, level, ancestors);
      res.json(breakdown);
    } catch (error) {
      console.error("Error fetching classification breakdown:", error);
      res.status(500).json({ error: "Failed to fetch classification breakdown" });
    }
  });
}
