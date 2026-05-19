import type { Express, Request, Response } from "express";
import type { Server } from "http";
import { query } from "../db/connection";
import { resolveIdentity, detectAuthProvider, resolveUserId } from "../auth/identity";
import { getFeatureFlags, setFeatureFlag } from "../config/feature-flags";
import {
  getUserPersona,
  setUserPersona,
  getPersonaConfig,
  VALID_PERSONAS,
  PERSONA_CONFIGS,
  type PersonaType,
} from "../auth/personas";
import { initAgentRuntime, getNerveStatus, getInsights, getSkills, promoteInsightToSkill } from "../agent-runtime/index";
import { connectorRegistry } from "../platform/connectors/index";
import { getCapabilityRegistry } from "../platform/capabilities/capability-registry";
import { registerMcpToolAsCapability } from "../platform/capabilities/capability-loader";
import {
  getPendingApprovals,
  resolveApproval,
  getTaskAuditTrail,
  getDailyAuditSummary,
} from "../platform/governance/index";
import { registerWorkflowRoutes } from "./workflows";
import { registerMissionControlRoutes } from "./mission-control";
import { registerBoardRoutes } from "./boards";
import { registerNotificationRoutes } from "./notifications";
import { registerChatHistoryRoutes } from "./chat-history";
import { initNotifier } from "../platform/notifications/notifier";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  initNotifier(query as any);

  // --- Auth ---
  app.get("/api/auth/me", (req: Request, res: Response) => {
    const identity = resolveIdentity(req);
    const provider = detectAuthProvider();
    res.json({
      userId: provider === "none" ? null : (identity.userId !== "anonymous" ? identity.userId : null),
      displayName: identity.displayName || null,
      source: identity.source,
    });
  });

  // --- Feature Flags ---
  app.get("/api/config/flags", async (_req: Request, res: Response) => {
    try {
      const flags = await getFeatureFlags();
      res.json(flags);
    } catch (err) {
      res.status(500).json({ error: "Failed to load feature flags" });
    }
  });

  app.post("/api/config/flags", async (req: Request, res: Response) => {
    try {
      const { key, value } = req.body;
      if (!key || typeof value !== "boolean") {
        return res.status(400).json({ error: "key (string) and value (boolean) required" });
      }
      await setFeatureFlag(key, value);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to set feature flag" });
    }
  });

  // --- Personas ---
  app.get("/api/persona", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const persona = await getUserPersona(userId);
      const config = getPersonaConfig(persona);
      res.json({ persona, config });
    } catch (err) {
      res.status(500).json({ error: "Failed to get persona" });
    }
  });

  app.post("/api/persona", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const { persona } = req.body;
      if (!persona || !VALID_PERSONAS.includes(persona)) {
        return res.status(400).json({
          error: `Invalid persona. Valid: ${VALID_PERSONAS.join(", ")}`,
        });
      }
      await setUserPersona(userId, persona as PersonaType);
      const config = getPersonaConfig(persona as PersonaType);
      res.json({ persona, config });
    } catch (err) {
      res.status(500).json({ error: "Failed to set persona" });
    }
  });

  app.get("/api/persona/all", (_req: Request, res: Response) => {
    res.json(PERSONA_CONFIGS);
  });

  // --- Governance / Inbox ---
  app.get("/api/inbox", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      const approvals = await getPendingApprovals(userId === "anonymous" ? undefined : userId);
      res.json(approvals);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch inbox" });
    }
  });

  app.post("/api/inbox/:id/approve", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      await resolveApproval(req.params.id, { decision: "approve", userId, reason: req.body.reason });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to approve" });
    }
  });

  app.post("/api/inbox/:id/reject", async (req: Request, res: Response) => {
    try {
      const userId = resolveUserId(req);
      await resolveApproval(req.params.id, { decision: "reject", userId, reason: req.body.reason });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to reject" });
    }
  });

  app.get("/api/governance/audit/:taskId", async (req: Request, res: Response) => {
    try {
      const trail = await getTaskAuditTrail(req.params.taskId);
      res.json(trail);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch audit trail" });
    }
  });

  app.get("/api/governance/report", async (req: Request, res: Response) => {
    try {
      const date = (req.query.date as string) || new Date().toISOString().split("T")[0];
      const summary = await getDailyAuditSummary(date);
      res.json(summary);
    } catch (err) {
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // --- Nerve System Status ---
  app.get("/api/nerve/status", async (_req: Request, res: Response) => {
    try {
      const status = await getNerveStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: "Failed to get nerve status" });
    }
  });

  // --- Memory System (Insight Vault + Skills) ---
  app.get("/api/memory/insights", async (_req: Request, res: Response) => {
    try {
      const insights = await getInsights();
      res.json(insights);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch insights" });
    }
  });

  app.get("/api/memory/skills", async (_req: Request, res: Response) => {
    try {
      const skills = await getSkills();
      res.json(skills);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch skills" });
    }
  });

  app.post("/api/memory/skills/promote/:insightId", async (req: Request, res: Response) => {
    try {
      const skillId = await promoteInsightToSkill(req.params.insightId);
      if (!skillId) {
        return res.status(404).json({ error: "Insight not found or promotion failed" });
      }
      res.json({ success: true, skillId });
    } catch (err) {
      res.status(500).json({ error: "Failed to promote insight" });
    }
  });

  // --- Board Query (read-only SQL for widgets) ---
  app.post("/api/board/query", async (req: Request, res: Response) => {
    try {
      const { sql, connectorId } = req.body;
      if (!sql || typeof sql !== "string") {
        return res.status(400).json({ error: "sql (string) is required" });
      }
      const trimmed = sql.trim();
      if (!/^\s*(SELECT|WITH)\b/i.test(trimmed)) {
        return res.status(400).json({ error: "Only SELECT queries are allowed" });
      }
      const FORBIDDEN = [
        /\b(CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i,
        /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT)\b/i,
        /\b(GRANT|REVOKE|VACUUM|ANALYZE|REINDEX)\b/i,
        /\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i,
        /\b(pg_sleep|pg_terminate|pg_cancel)\b/i,
      ];
      for (const pattern of FORBIDDEN) {
        if (pattern.test(trimmed)) {
          return res.status(400).json({ error: "Forbidden SQL pattern detected" });
        }
      }
      const targetConnector = connectorId || 'example_db';
      const result = await connectorRegistry.execute({
        connectorId: targetConnector,
        query: trimmed,
      });
      const rows = result.rows.slice(0, 500) as Record<string, unknown>[];
      res.json({
        rows,
        columns: rows.length > 0 ? Object.keys(rows[0]) : [],
        rowCount: rows.length,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Query failed" });
    }
  });

  // --- Connectors ---
  app.get("/api/connectors", (_req: Request, res: Response) => {
    const connectors = connectorRegistry.list().map(c => ({
      id: c.id,
      type: c.type,
      name: c.name,
      description: c.description,
      config: Object.fromEntries(
        Object.entries(c.config).filter(([_, v]) => typeof v !== 'function')
      ),
    }));
    res.json(connectors);
  });

  app.get("/api/connectors/test", async (req: Request, res: Response) => {
    try {
      const serverUrl = req.query.url as string;
      const apiKey = req.query.apiKey as string | undefined;
      if (!serverUrl) {
        return res.status(400).json({ error: "url query parameter is required" });
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Accept": "application/json",
      };
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const rpcRes = await fetch(serverUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: "test", method: "tools/list", params: {} }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!rpcRes.ok) {
        return res.json({ ok: false, error: `HTTP ${rpcRes.status}` });
      }
      const json = await rpcRes.json() as any;
      if (json.error) {
        return res.json({ ok: false, error: json.error.message || "RPC error" });
      }
      const tools = Array.isArray(json.result?.tools) ? json.result.tools : [];
      res.json({ ok: true, tools });
    } catch (err) {
      const msg = err instanceof Error && err.name === "AbortError"
        ? "Connection timed out (5s)"
        : err instanceof Error ? err.message : "Connection failed";
      res.json({ ok: false, error: msg });
    }
  });

  app.post("/api/connectors/register", async (req: Request, res: Response) => {
    try {
      const { id, name, serverUrl, apiKey } = req.body;
      if (!id || !name || !serverUrl) {
        return res.status(400).json({ error: "id, name, and serverUrl are required" });
      }
      if (connectorRegistry.has(id)) {
        return res.status(409).json({ error: `Connector "${id}" already registered` });
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Accept": "application/json",
      };
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const rpcRes = await fetch(serverUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: "discover", method: "tools/list", params: {} }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!rpcRes.ok) {
        return res.status(502).json({ error: `MCP server returned HTTP ${rpcRes.status}` });
      }
      const json = await rpcRes.json() as any;
      if (json.error) {
        return res.status(502).json({ error: json.error.message || "MCP RPC error" });
      }
      const tools = Array.isArray(json.result?.tools) ? json.result.tools : [];
      const toolNames = tools.map((t: any) => t.name as string);

      connectorRegistry.register({
        id,
        type: "mcp",
        name,
        description: `MCP server: ${name}`,
        config: { type: "mcp", serverUrl, serverName: name, toolNames, apiKey },
      });

      for (const tool of tools) {
        registerMcpToolAsCapability(id, name, tool.name, tool.description).catch(() => {});
      }

      res.json({ success: true, id, toolCount: toolNames.length, tools: toolNames });
    } catch (err) {
      const msg = err instanceof Error && err.name === "AbortError"
        ? "MCP server timed out (5s)"
        : err instanceof Error ? err.message : "Registration failed";
      res.status(500).json({ error: msg });
    }
  });

  // --- Capabilities ---
  app.get("/api/capabilities", async (req: Request, res: Response) => {
    try {
      const registry = getCapabilityRegistry();
      const category = req.query.category as string | undefined;
      const all = category ? registry.listByCategory(category as any) : registry.list();
      const mapped = all.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        category: c.category,
        tags: c.tags,
        execution: c.execution,
        metadata: c.metadata,
        telemetry: c.telemetry,
        registeredAt: c.registeredAt,
      }));
      res.json(mapped);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch capabilities" });
    }
  });

  app.get("/api/capabilities/search", async (req: Request, res: Response) => {
    try {
      const q = req.query.q as string;
      if (!q) return res.status(400).json({ error: "q query parameter is required" });
      const limit = parseInt(req.query.limit as string) || 10;
      const { searchCapabilities: search } = await import("../platform/capabilities/capability-search");
      const results = await search(q, { limit });
      res.json(results.map((r) => ({ ...r.capability, score: r.score, embedding: undefined })));
    } catch (err) {
      res.status(500).json({ error: "Search failed" });
    }
  });

  app.get("/api/capabilities/:id/telemetry", (req: Request, res: Response) => {
    const registry = getCapabilityRegistry();
    const telemetry = registry.getTelemetry(req.params.id);
    if (!telemetry) return res.status(404).json({ error: "Capability not found" });
    res.json(telemetry);
  });

  registerWorkflowRoutes(app);
  registerMissionControlRoutes(app);
  registerBoardRoutes(app);
  registerNotificationRoutes(app);
  registerChatHistoryRoutes(app);

  // --- New Agent Runtime (feature-flagged) ---
  await initAgentRuntime(httpServer);

  return httpServer;
}
