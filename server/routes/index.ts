import type { Express } from "express";
import type { Server } from "http";
import { storage } from "../postgres-storage";
import { registerKpiRoutes } from "./kpi";
import { registerDowntimeRoutes } from "./downtime";
import { registerStationRoutes } from "./stations";
import { registerScrewRoutes } from "./screw";
import { registerCompareRoutes } from "./compare";
import { registerCaseFileRoutes } from "./case-file";
import { registerCopilotRoutes } from "../agent/copilot-routes";
import { registerCopilotWs } from "../agent/copilot-ws";
import { registerDeepAgentWs, registerDeepAgentRoutes } from "../deep-agent/routes";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  await storage.loadData();

  registerCopilotWs(httpServer);
  registerCopilotRoutes(app);
  registerDeepAgentWs(httpServer);
  registerDeepAgentRoutes(app);
  registerKpiRoutes(app);
  registerDowntimeRoutes(app);
  registerStationRoutes(app);
  registerScrewRoutes(app);
  registerCompareRoutes(app);
  registerCaseFileRoutes(app);

  return httpServer;
}
