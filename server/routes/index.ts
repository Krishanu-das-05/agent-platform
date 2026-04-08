import type { Express, Request, Response } from "express";
import type { Server } from "http";
import { storage } from "../postgres-storage";
import { resolveIdentity, detectAuthProvider } from "../auth/identity";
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

  app.get("/api/auth/me", (req: Request, res: Response) => {
    const identity = resolveIdentity(req);
    const provider = detectAuthProvider();
    res.json({
      userId: provider === "none" ? null : (identity.userId !== "anonymous" ? identity.userId : null),
      displayName: identity.displayName || null,
      source: identity.source,
    });
  });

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
