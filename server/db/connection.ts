import pg from "pg";
import { getConfig } from "../config";

const { Pool } = pg;

export type SqlParam = string | number | boolean | null | string[] | number[];

let currentPool: pg.Pool | null = null;

function createPool(): pg.Pool {
  const connStr = getConfig().databaseUrl;
  const needsSsl = connStr.includes("sslmode=require") || getConfig().isProduction;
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

export async function initPool(): Promise<void> {
  if (currentPool) return;
  console.log("[db] Connecting to PostgreSQL...");
  currentPool = createPool();
}

export function getPool(): pg.Pool {
  if (!currentPool) {
    currentPool = createPool();
  }
  return currentPool;
}

export function getConnectionString(): string {
  return getConfig().databaseUrl;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params?: SqlParam[]
): Promise<{ rows: T[]; rowCount: number }> {
  const result = await getPool().query(text, params);
  return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params?: SqlParam[]
): Promise<T | null> {
  const result = await getPool().query(text, params);
  return (result.rows[0] as T) ?? null;
}

export async function getClient(): Promise<pg.PoolClient> {
  return await getPool().connect();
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
  if (currentPool) {
    await currentPool.end();
    currentPool = null;
  }
}
