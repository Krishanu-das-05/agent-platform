import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getFilters, getCompareDateRanges } from "./helpers";
import type { DateRange } from "@shared/schema";
import type { DowntimeFilters } from "../storage";

export function registerCompareRoutes(app: Express): void {

  app.get("/api/compare", async (req, res) => {
    try {
      const aFrom = req.query.aFrom as string;
      const aTo = req.query.aTo as string;
      const bFrom = req.query.bFrom as string;
      const bTo = req.query.bTo as string;
      
      if (!aFrom || !aTo || !bFrom || !bTo) {
        res.status(400).json({ error: "Missing required date parameters: aFrom, aTo, bFrom, bTo" });
        return;
      }
      
      const { periodA, periodB } = await getCompareDateRanges(req);
      
      const shifts = req.query.shifts 
        ? (req.query.shifts as string).split(',').map(Number).filter((n: number) => !isNaN(n)) 
        : undefined;
      const downtimeTypes = req.query.types 
        ? (req.query.types as string).split(',') 
        : undefined;
      
      const compareData = await storage.getCompareData(periodA, periodB, { shifts, downtimeTypes });
      res.json(compareData);
    } catch (error) {
      console.error("Error fetching compare data:", error);
      res.status(500).json({ error: "Failed to fetch compare data" });
    }
  });

  app.get("/api/compare/summary", async (req, res) => {
    try {
      const { periodA, periodB } = await getCompareDateRanges(req);
      
      if (!periodA.from || !periodA.to || !periodB.from || !periodB.to) {
        res.status(400).json({ error: "Missing required date parameters: fromA, toA, fromB, toB" });
        return;
      }
      
      const type = req.query.type as string | undefined;
      const station = req.query.station as string | undefined;
      
      const filtersA: DowntimeFilters = { 
        dateRange: periodA,
        downtimeTypes: type ? [type] : undefined,
        stations: station ? [station] : undefined
      };
      const filtersB: DowntimeFilters = { 
        dateRange: periodB,
        downtimeTypes: type ? [type] : undefined,
        stations: station ? [station] : undefined
      };
      
      const [summaryA, summaryB, typeBreakdownA, typeBreakdownB, stationLossesA, stationLossesB, trendA, trendB] = await Promise.all([
        storage.getProductionSummary(periodA),
        storage.getProductionSummary(periodB),
        storage.getDowntimeBreakdownByType(filtersA),
        storage.getDowntimeBreakdownByType(filtersB),
        storage.getStationLossesFromDowntime(filtersA),
        storage.getStationLossesFromDowntime(filtersB),
        storage.getTrendData(periodA),
        storage.getTrendData(periodB)
      ]);
      
      const totalDowntimeA = typeBreakdownA.reduce((sum, t) => sum + t.totalDuration, 0);
      const totalDowntimeB = typeBreakdownB.reduce((sum, t) => sum + t.totalDuration, 0);
      
      const metrics = {
        actualA: summaryA?.actual || 0,
        actualB: summaryB?.actual || 0,
        planA: summaryA?.planned || 0,
        planB: summaryB?.planned || 0,
        downtimeHoursA: Math.round(totalDowntimeA / 3600 * 10) / 10,
        downtimeHoursB: Math.round(totalDowntimeB / 3600 * 10) / 10,
        availabilityA: summaryA?.availability || 0,
        availabilityB: summaryB?.availability || 0
      };
      
      const alignedDays = Math.min(trendA.length, trendB.length);
      const trend = [];
      for (let i = 0; i < alignedDays; i++) {
        const dayA = trendA[i];
        const dayB = trendB[i];
        const hoursA = Math.abs(dayA?.delta || 0) * 0.5;
        const hoursB = Math.abs(dayB?.delta || 0) * 0.5;
        trend.push({
          dayNumber: i + 1,
          dateA: dayA?.date || "",
          dateB: dayB?.date || "",
          hoursA: Math.round(hoursA * 10) / 10,
          hoursB: Math.round(hoursB * 10) / 10,
          delta: Math.round((hoursB - hoursA) * 10) / 10
        });
      }
      
      const typeMapA = new Map(typeBreakdownA.map(t => [t.messageType, t.totalDuration]));
      const typeMapB = new Map(typeBreakdownB.map(t => [t.messageType, t.totalDuration]));
      const allTypes = new Set([...Array.from(typeMapA.keys()), ...Array.from(typeMapB.keys())]);
      
      const typeRankings = Array.from(allTypes).map(typeName => {
        const durationA = typeMapA.get(typeName) || 0;
        const durationB = typeMapB.get(typeName) || 0;
        const delta = durationB - durationA;
        const percentChange = durationA > 0 ? Math.round(((durationB - durationA) / durationA) * 100) : (durationB > 0 ? 100 : 0);
        return {
          name: typeName,
          durationA: Math.round(durationA),
          durationB: Math.round(durationB),
          delta: Math.round(delta),
          percentChange
        };
      });
      
      const typesGotWorse = typeRankings.filter(t => t.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 10);
      const typesGotBetter = typeRankings.filter(t => t.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 10);
      
      const stationMapA = new Map(stationLossesA.map(s => [s.stationId, s.totalDuration]));
      const stationMapB = new Map(stationLossesB.map(s => [s.stationId, s.totalDuration]));
      const allStations = new Set([...Array.from(stationMapA.keys()), ...Array.from(stationMapB.keys())]);
      
      const stationRankings = Array.from(allStations).map(stationId => {
        const durationA = stationMapA.get(stationId) || 0;
        const durationB = stationMapB.get(stationId) || 0;
        const delta = durationB - durationA;
        const percentChange = durationA > 0 ? Math.round(((durationB - durationA) / durationA) * 100) : (durationB > 0 ? 100 : 0);
        return {
          name: stationId,
          durationA: Math.round(durationA),
          durationB: Math.round(durationB),
          delta: Math.round(delta),
          percentChange
        };
      });
      
      const stationsGotWorse = stationRankings.filter(s => s.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 10);
      const stationsGotBetter = stationRankings.filter(s => s.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 10);
      
      const truncated = trendA.length !== trendB.length;
      
      res.json({
        periodA: { from: periodA.from, to: periodA.to },
        periodB: { from: periodB.from, to: periodB.to },
        metrics,
        trend,
        typesGotWorse,
        typesGotBetter,
        stationsGotWorse,
        stationsGotBetter,
        truncated,
        alignedDays
      });
    } catch (error) {
      console.error("Error fetching compare summary:", error);
      res.status(500).json({ error: "Failed to fetch compare summary" });
    }
  });
}
