import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getDateRange, getFilters } from "./helpers";
import type { OeeCategory } from "@shared/schema";

export function registerStationRoutes(app: Express): void {

  app.get("/api/stations/all", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const stations = await storage.getAllStationsWithLosses(filters);
      res.json(stations);
    } catch (error) {
      console.error("Error fetching all stations:", error);
      res.status(500).json({ error: "Failed to fetch all stations" });
    }
  });

  app.get("/api/stations", async (req, res) => {
    try {
      const category = req.query.category as OeeCategory;
      const dateRange = await getDateRange(req);
      
      if (category) {
        const stations = await storage.getStationsByCategory(category, dateRange);
        res.json(stations);
      } else {
        const stations = await storage.getStationsByCategory("equipmentFailures", dateRange);
        res.json(stations);
      }
    } catch (error) {
      console.error("Error fetching stations:", error);
      res.status(500).json({ error: "Failed to fetch stations" });
    }
  });

  app.get("/api/stations/severity", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const stations = await storage.getAllStationsWithLosses(filters);
      
      if (!stations || stations.length === 0) {
        res.json([]);
        return;
      }
      
      const zoneMapping: Record<string, string> = {
        "NO_STATION": "Unassigned",
        "320": "Fondsitze", "321": "Fondsitze", "322": "Fondsitze", "323": "Fondsitze",
        "324": "Lehnen", "325": "Lehnen", "326": "Lehnen", "327": "Lehnen",
        "328": "Montage", "329": "Montage", "330": "Montage", "331": "Montage", "332": "Montage",
        "333": "Endmontage", "334": "Endmontage", "335": "Endmontage", "336": "Endmontage",
        "337": "Prüfung", "338": "Prüfung", "339": "Prüfung",
        "340": "Verpackung", "341": "Verpackung", "342": "Verpackung"
      };
      
      const maxDowntime = Math.max(...stations.map(s => s.lossValue), 1);
      
      let baselineData: Map<string, number> | null = null;
      if (req.query.baseline) {
        const baselineDates = (req.query.baseline as string).split(',');
        if (baselineDates.length === 2) {
          const baselineFilters = { 
            ...filters, 
            dateRange: { from: baselineDates[0], to: baselineDates[1] } 
          };
          const baselineStations = await storage.getAllStationsWithLosses(baselineFilters);
          baselineData = new Map(baselineStations.map(s => [s.id, s.lossValue]));
        }
      }
      
      const result = stations.map(station => {
        const topType = station.downtimeTypes 
          ? Object.entries(station.downtimeTypes).sort((a, b) => b[1] - a[1])[0]?.[0] || null
          : null;
        
        const delta = baselineData 
          ? station.lossValue - (baselineData.get(station.id) || 0)
          : null;
        
        return {
          id: station.id,
          name: station.name,
          zone: zoneMapping[station.id] || "Unknown",
          downtimeMinutes: Math.round(station.lossValue * 60),
          lostCars: Math.round(station.lossValue * 10) / 10,
          eventCount: station.eventCount,
          topType,
          severity: Math.round((station.lossValue / maxDowntime) * 100) / 100,
          delta
        };
      }).sort((a, b) => b.severity - a.severity);
      
      res.json(result);
    } catch (error) {
      console.error("Error fetching stations severity:", error);
      res.status(500).json({ error: "Failed to fetch stations severity" });
    }
  });

  app.get("/api/stations/:stationId", async (req, res) => {
    try {
      const stationId = decodeURIComponent(req.params.stationId);
      const filters = await getFilters(req);
      const station = await storage.getStationById(stationId, filters);
      res.json(station);
    } catch (error) {
      console.error("Error fetching station:", error);
      res.status(500).json({ error: "Failed to fetch station" });
    }
  });
}
