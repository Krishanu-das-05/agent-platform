import dotenv from "dotenv";
dotenv.config({ override: true });

import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes/index";
import { serveStatic } from "./static";
import { createServer } from "http";
import { getConfig, logConfigStatus, validateConfig } from "./config";

const { valid, missing } = validateConfig();
if (!valid) {
  console.error(`\nFATAL: Missing required environment variables: ${missing.join(", ")}`);
  console.error(`  → Copy .env.example to .env and fill in your values.`);
  console.error(`  → See docs/SETUP.md for details.\n`);
  process.exit(1);
}

logConfigStatus();

process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled rejection:', reason);
  process.exit(1);
});

import { closeConnection, initPool } from "./db/connection";
import { initializeDeepAgent } from "./deep-agent/index";
import { ensureSchemaV2 } from "./db/schema-v2-setup";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, unknown> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  try {
    await initPool();

    const { query } = await import("./db/connection");

    const appTables = [
      {
        name: "copilot_threads",
        create: `CREATE TABLE IF NOT EXISTS public.copilot_threads (
          id SERIAL PRIMARY KEY, thread_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL,
          title TEXT DEFAULT 'New conversation', message_preview TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        indexes: [
          `CREATE INDEX IF NOT EXISTS idx_copilot_threads_user ON public.copilot_threads(user_id)`,
          `CREATE INDEX IF NOT EXISTS idx_copilot_threads_updated ON public.copilot_threads(updated_at)`,
        ],
      },
      {
        name: "deep_agent_threads",
        create: `CREATE TABLE IF NOT EXISTS public.deep_agent_threads (
          id SERIAL PRIMARY KEY, thread_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT 'New Investigation',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        indexes: [
          `CREATE INDEX IF NOT EXISTS idx_deep_agent_threads_user_id ON public.deep_agent_threads(user_id)`,
          `CREATE INDEX IF NOT EXISTS idx_deep_agent_threads_thread_id ON public.deep_agent_threads(thread_id)`,
        ],
      },
      {
        name: "deep_system_skills",
        create: `CREATE TABLE IF NOT EXISTS public.deep_system_skills (
          id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL,
          content TEXT NOT NULL, domain TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
          active BOOLEAN NOT NULL DEFAULT true
        )`,
        indexes: [],
      },
      {
        name: "deep_user_skills",
        create: `CREATE TABLE IF NOT EXISTS public.deep_user_skills (
          id SERIAL PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
          description TEXT NOT NULL, content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        indexes: [
          `CREATE INDEX IF NOT EXISTS idx_deep_user_skills_user_id ON public.deep_user_skills(user_id)`,
        ],
      },
    ];

    for (const table of appTables) {
      try {
        await query(table.create);
        for (const idx of table.indexes) {
          await query(idx);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("must be owner") || msg.includes("already exists")) {
          console.log(`[db] Skipping ${table.name} — already exists (owned by another role)`);
        } else {
          throw err;
        }
      }
    }
    console.log("[db] App tables ready");

    await ensureSchemaV2();
  } catch (err) {
    console.error(`\nFATAL: Database initialization failed:`, err instanceof Error ? err.message : err);
    console.error(`  → Check your database configuration and credentials.\n`);
    process.exit(1);
  }
  await registerRoutes(httpServer, app);

  initializeDeepAgent().catch((err) => {
    console.error("[deep-agent] Non-fatal initialization error:", err instanceof Error ? err.message : err);
    console.warn("[deep-agent] Deep Analysis Mode will be unavailable until initialization succeeds.");
  });

  app.use((err: Error & { status?: number; statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    console.error("Unhandled error:", err);
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  const config = getConfig();
  if (config.isProduction) {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = config.port;
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
    },
    () => {
      log(`serving on port ${port}`);
    },
  );

  const { stopNerveSystem } = await import("./agent-runtime/index");

  const shutdown = async (signal: string) => {
    log(`${signal} received — shutting down gracefully`);
    stopNerveSystem();
    httpServer.close(async () => {
      await closeConnection();
      log("Server closed");
      process.exit(0);
    });
    setTimeout(() => {
      log("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
})();
