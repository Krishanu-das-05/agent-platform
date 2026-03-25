import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getDateRange, getFilters } from "./helpers";

export function registerScrewRoutes(app: Express): void {

  app.get("/api/qstops", async (req, res) => {
    try {
      const stationId = req.query.stationId as string;
      const filters = await getFilters(req);
      
      if (stationId) {
        const qstops = await storage.getStationQStops(decodeURIComponent(stationId), filters.dateRange, filters.shifts);
        res.json(qstops);
      } else {
        const qstops = await storage.getQStops(filters.dateRange);
        res.json(qstops);
      }
    } catch (error) {
      console.error("Error fetching qstops:", error);
      res.status(500).json({ error: "Failed to fetch qstops" });
    }
  });

  app.get("/api/qstops/all", async (req, res) => {
    try {
      const dateRange = await getDateRange(req);
      const qstops = await storage.getQStops(dateRange);
      res.json(qstops);
    } catch (error) {
      console.error("Error fetching all qstops:", error);
      res.status(500).json({ error: "Failed to fetch qstops" });
    }
  });

  app.get("/api/plc-messages", async (req, res) => {
    try {
      const stationId = req.query.stationId as string;
      const filters = await getFilters(req);
      
      if (stationId) {
        const messages = await storage.getStationPlcMessages(decodeURIComponent(stationId), filters.dateRange, filters.shifts);
        res.json(messages);
      } else {
        const messages = await storage.getPlcMessages(filters.dateRange);
        res.json(messages);
      }
    } catch (error) {
      console.error("Error fetching plc messages:", error);
      res.status(500).json({ error: "Failed to fetch plc messages" });
    }
  });

  app.get("/api/plc-messages/all", async (req, res) => {
    try {
      const messages = await storage.getAllPlcMessages();
      res.json(messages);
    } catch (error) {
      console.error("Error fetching all plc messages:", error);
      res.status(500).json({ error: "Failed to fetch plc messages" });
    }
  });
}
