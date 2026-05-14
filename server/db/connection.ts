import pg from "pg";
import { getConfig } from "../config";

const { Pool } = pg;

export type SqlParam = string | number | boolean | null | string[] | number[];

const isDatabricks = !!process.env.DATABRICKS_HOST;

let currentPool: pg.Pool | null = null;
let currentToken: string | null = null;
let refreshTimer: ReturnType<typeof setInterval> | null = null;
const refreshCallbacks: Array<() => void> = [];

let activeStreams = 0;
export function markStreamActive(): void { activeStreams++; }
export function markStreamDone(): void { activeStreams = Math.max(0, activeStreams - 1); }

export function onPoolRefresh(cb: () => void): void {
  refreshCallbacks.push(cb);
}

async function fetchOAuthToken(): Promise<string> {
  const host = process.env.DATABRICKS_HOST;
  const clientId = process.env.DATABRICKS_CLIENT_ID;
  const clientSecret = process.env.DATABRICKS_CLIENT_SECRET;

  if (!host || !clientId || !clientSecret) {
    throw new Error("Missing DATABRICKS_HOST, DATABRICKS_CLIENT_ID, or DATABRICKS_CLIENT_SECRET");
  }

  const url = `https://${host}/oidc/v1/token`;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
    scope: "all-apis",
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OAuth token fetch failed (${res.status}): ${text}`);
  }

  const json = await res.json() as { access_token: string };
  return json.access_token;
}

async function fetchOAuthTokenWithRetry(maxRetries = 3): Promise<string> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fetchOAuthToken();
    } catch (err) {
      if (attempt === maxRetries) throw err;
      const delay = Math.pow(2, attempt - 1) * 1000;
      console.warn(`[db] Token fetch attempt ${attempt}/${maxRetries} failed, retrying in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw new Error("Unreachable");
}

function createDatabricksPool(token: string): pg.Pool {
  const pool = new Pool({
    host: process.env.PGHOST,
    port: parseInt(process.env.PGPORT || "5432", 10),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: token,
    ssl: { rejectUnauthorized: false },
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  pool.on('error', (err) => {
    console.error('[db] Idle client error (connection terminated by server):', err.message);
  });
  return pool;
}

function createStandardPool(): pg.Pool {
  const connStr = getConfig().databaseUrl;
  const needsSsl = connStr.includes("sslmode=require") || connStr.includes(".azure.com") || getConfig().isProduction;
  const pool = new Pool({
    connectionString: connStr,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  pool.on('error', (err) => {
    console.error('[db] Idle client error:', err.message);
  });
  return pool;
}

function isAuthError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes("authentication failed") || msg.includes("invalid authorization") || msg.includes("password authentication failed")) return true;
  }
  if (typeof err === "object" && err !== null && "code" in err && (err as Record<string, unknown>).code === "28P01") return true;
  return false;
}

async function refreshPool(): Promise<void> {
  if (activeStreams > 0) {
    console.log(`[db] Deferring OAuth refresh — ${activeStreams} active stream(s), retrying in 5min`);
    setTimeout(() => refreshPool().catch(console.error), 5 * 60 * 1000);
    return;
  }
  console.log("[db] Refreshing OAuth token...");
  try {
    const token = await fetchOAuthTokenWithRetry();
    const oldPool = currentPool;
    currentPool = createDatabricksPool(token);
    currentToken = token;
    if (oldPool) {
      setTimeout(async () => {
        try { await oldPool.end(); } catch {}
      }, 30_000);
    }
    for (const cb of refreshCallbacks) {
      try { cb(); } catch (e) { console.warn("[db] Refresh callback error:", e); }
    }
    console.log("[db] OAuth token refreshed, pool recreated");
  } catch (err) {
    console.error("[db] Token refresh failed after retries:", err);
  }
}

export async function initPool(): Promise<void> {
  if (currentPool) return;

  if (isDatabricks) {
    console.log("[db] Databricks mode — fetching OAuth token...");
    const token = await fetchOAuthTokenWithRetry();
    currentPool = createDatabricksPool(token);
    currentToken = token;
    console.log("[db] Connected with OAuth token");

    refreshTimer = setInterval(() => {
      refreshPool().catch(console.error);
    }, 45 * 60 * 1000);
  } else {
    console.log("[db] Standard mode — using DATABASE_URL");
    currentPool = createStandardPool();
  }
}

export function getPool(): pg.Pool {
  if (!currentPool) {
    if (isDatabricks) {
      throw new Error("[db] getPool() called before initPool() in Databricks mode. Ensure initPool() is awaited during startup.");
    }
    currentPool = createStandardPool();
  }
  return currentPool;
}

export function getConnectionString(): string {
  if (isDatabricks) {
    if (!currentToken) {
      console.warn("[db] getConnectionString() called before initPool() — token not available yet");
    }
    const host = process.env.PGHOST;
    const port = process.env.PGPORT || "5432";
    const db = process.env.PGDATABASE;
    const user = process.env.PGUSER;
    const password = currentToken || "";
    return `postgresql://${encodeURIComponent(user!)}:${encodeURIComponent(password)}@${host}:${port}/${db}?sslmode=require`;
  }
  return getConfig().databaseUrl;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params?: SqlParam[]
): Promise<{ rows: T[]; rowCount: number }> {
  try {
    const result = await getPool().query(text, params);
    return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
  } catch (err) {
    if (isDatabricks && isAuthError(err)) {
      console.warn("[db] Auth error detected, refreshing token and retrying query...");
      await refreshPool();
      const result = await getPool().query(text, params);
      return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
    }
    throw err;
  }
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params?: SqlParam[]
): Promise<T | null> {
  try {
    const result = await getPool().query(text, params);
    return (result.rows[0] as T) ?? null;
  } catch (err) {
    if (isDatabricks && isAuthError(err)) {
      console.warn("[db] Auth error detected, refreshing token and retrying query...");
      await refreshPool();
      const result = await getPool().query(text, params);
      return (result.rows[0] as T) ?? null;
    }
    throw err;
  }
}

export async function getClient(): Promise<pg.PoolClient> {
  try {
    return await getPool().connect();
  } catch (err) {
    if (isDatabricks && isAuthError(err)) {
      console.warn("[db] Auth error on connect, refreshing token and retrying...");
      await refreshPool();
      return await getPool().connect();
    }
    throw err;
  }
}

export async function getAgentClient(): Promise<pg.PoolClient> {
  const client = await getClient();
  try {
    const schema = getConfig().agentDataSchema;
    await client.query(`SET search_path TO ${schema}, public`);
    return client;
  } catch (err) {
    client.release();
    throw err;
  }
}

export async function agentQuery<T = Record<string, unknown>>(
  text: string,
  params?: SqlParam[]
): Promise<{ rows: T[]; rowCount: number }> {
  const client = await getAgentClient();
  try {
    const result = await client.query(text, params);
    return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
  } finally {
    client.release();
  }
}

export async function checkConnection(): Promise<boolean> {
  try {
    await getPool().query("SELECT 1");
    return true;
  } catch (error) {
    console.error("Database connection failed:", error);
    return false;
  }
}

export async function closeConnection(): Promise<void> {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (currentPool) {
    await currentPool.end();
    currentPool = null;
  }
}
