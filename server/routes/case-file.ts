import type { Express } from "express";
import { storage } from "../postgres-storage";
import { getFilters } from "./helpers";

export function registerCaseFileRoutes(app: Express): void {

  app.get("/api/case-file/overview", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const focus = req.query.focus as string | undefined;
      
      let focusFilters = { ...filters };
      if (focus) {
        const [focusType, focusValue] = focus.split(':');
        if (focusType === 'type' && focusValue) {
          focusFilters.downtimeTypes = [focusValue];
        } else if (focusType === 'station' && focusValue) {
          focusFilters.stations = [focusValue];
        }
      }
      
      const [storyLadder, heatmap, events, plantSummary] = await Promise.all([
        storage.getStoryLadder(focusFilters),
        storage.getCalendarHeatmap(focusFilters),
        storage.getDowntimeEvents(focusFilters),
        storage.getPlantSummary(focusFilters)
      ]);
      
      const totalDowntime = events.reduce((sum, e) => sum + (e.downtimeDuration || 0), 0);
      
      const typeMap = new Map<string, number>();
      events.forEach(e => {
        const type = e.downtimeType || "Unknown";
        typeMap.set(type, (typeMap.get(type) || 0) + (e.downtimeDuration || 0));
      });
      
      const topContributors = Array.from(typeMap.entries())
        .map(([type, duration]) => ({
          type,
          duration: Math.round(duration / 3600 * 10) / 10,
          share: totalDowntime > 0 ? Math.round((duration / totalDowntime) * 1000) / 10 : 0
        }))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 5);
      
      const stationMap = new Map<string, number>();
      events.forEach(e => {
        if (e.productionStation) {
          stationMap.set(e.productionStation, (stationMap.get(e.productionStation) || 0) + (e.downtimeDuration || 0));
        }
      });
      
      const stationConcentration = Array.from(stationMap.entries())
        .map(([id, duration]) => ({
          id,
          duration: Math.round(duration / 3600 * 10) / 10,
          share: totalDowntime > 0 ? Math.round((duration / totalDowntime) * 1000) / 10 : 0
        }))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 5);
      
      const hourMap = new Map<number, number>();
      events.forEach(e => {
        if (e.downtimeStartDatetime) {
          try {
            const hour = new Date(e.downtimeStartDatetime).getHours();
            hourMap.set(hour, (hourMap.get(hour) || 0) + (e.downtimeDuration || 0));
          } catch {}
        }
      });
      
      const timeConcentration = Array.from(hourMap.entries())
        .map(([hour, duration]) => ({
          hour,
          duration: Math.round(duration / 3600 * 10) / 10,
          share: totalDowntime > 0 ? Math.round((duration / totalDowntime) * 1000) / 10 : 0
        }))
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 5);
      
      const classifiedEvents = events.filter(e => e.classification2 || e.classification3 || e.classification4);
      const coverage = events.length > 0 ? Math.round((classifiedEvents.length / events.length) * 100) / 100 : 0;
      
      const verdict = {
        delta: plantSummary.delta,
        dominantType: storyLadder.dominantType.name,
        mainStation: storyLadder.mainStation.id,
        peakWindow: storyLadder.peakWindow.value,
        coverage
      };
      
      const evidencePreview = events.slice(0, 5).map(e => ({
        id: e.id,
        type: e.downtimeType,
        station: e.productionStation,
        duration: Math.round((e.downtimeDuration || 0) / 3600 * 10) / 10,
        startTime: e.downtimeStartDatetime,
        description: e.downtimeDescription || e.messageText
      }));
      
      res.json({
        verdict,
        storyLadder,
        topContributors,
        stationConcentration,
        timeConcentration,
        evidencePreview
      });
    } catch (error) {
      console.error("Error fetching case file overview:", error);
      res.status(500).json({ error: "Failed to fetch case file overview" });
    }
  });

  app.get("/api/case-file/events", async (req, res) => {
    try {
      const filters = await getFilters(req);
      const station = req.query.station as string | undefined;
      const hour = req.query.hour as string | undefined;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;
      
      if (station) {
        filters.stations = [station];
      }
      
      let events = await storage.getDowntimeEvents(filters);
      
      if (hour !== undefined) {
        const targetHour = parseInt(hour);
        events = events.filter(e => {
          if (!e.downtimeStartDatetime) return false;
          try {
            return new Date(e.downtimeStartDatetime).getHours() === targetHour;
          } catch {
            return false;
          }
        });
      }
      
      const total = events.length;
      const paginatedEvents = events.slice(offset, offset + limit);
      
      res.json({
        events: paginatedEvents,
        total,
        filters: {
          type: filters.downtimeTypes?.[0] || null,
          station: station || null,
          hour: hour !== undefined ? parseInt(hour) : null
        }
      });
    } catch (error) {
      console.error("Error fetching case file events:", error);
      res.status(500).json({ error: "Failed to fetch case file events" });
    }
  });
}
