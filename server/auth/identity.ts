import type { IncomingMessage } from "http";
import type { Request } from "express";

/**
 * Auth Provider Abstraction
 *
 * Pluggable identity resolution for different deployment targets.
 * Configure via AUTH_PROVIDER env var or auto-detect from environment.
 *
 * Providers:
 *   "proxy"   — reads X-Forwarded-Email / X-Forwarded-User headers (reverse proxy / gateway)
 *   "custom"  — reads configurable headers from AUTH_HEADER_EMAIL / AUTH_HEADER_USER env vars
 *   "none"    — reads x-user-id header (client-sent, for local dev)
 */

export type AuthProvider = "proxy" | "custom" | "none";

export interface ResolvedIdentity {
  userId: string;
  displayName?: string;
  source: AuthProvider;
}

let _detectedProvider: AuthProvider | null = null;
let _loggedOnce = false;

function normalize(value: string | undefined | null): string {
  return (value || "").toLowerCase().trim();
}

function getHeader(req: Request | IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw || undefined;
}

export function detectAuthProvider(): AuthProvider {
  if (_detectedProvider) return _detectedProvider;

  const explicit = process.env.AUTH_PROVIDER?.trim().toLowerCase();
  if (explicit === "proxy") {
    _detectedProvider = "proxy";
  } else if (explicit === "custom") {
    _detectedProvider = "custom";
  } else if (explicit === "none") {
    _detectedProvider = "none";
  } else if (process.env.AUTH_PROXY_ENABLED === "true") {
    _detectedProvider = "proxy";
  } else {
    _detectedProvider = "none";
  }

  return _detectedProvider;
}

function resolveFromProxy(req: Request | IncomingMessage): ResolvedIdentity {
  const email = getHeader(req, "x-forwarded-email");
  const user = getHeader(req, "x-forwarded-user");
  const preferredUsername = getHeader(req, "x-forwarded-preferred-username");

  const userId = normalize(email) || normalize(user) || normalize(preferredUsername);
  const displayName = preferredUsername || email || user;

  if (userId) {
    return { userId, displayName, source: "proxy" };
  }

  return { userId: "anonymous", source: "proxy" };
}

function resolveFromCustom(req: Request | IncomingMessage): ResolvedIdentity {
  const emailHeader = process.env.AUTH_HEADER_EMAIL || "x-forwarded-email";
  const userHeader = process.env.AUTH_HEADER_USER || "x-forwarded-user";

  const email = getHeader(req, emailHeader);
  const user = getHeader(req, userHeader);

  const userId = normalize(email) || normalize(user);
  const displayName = email || user;

  if (userId) {
    return { userId, displayName, source: "custom" };
  }

  return { userId: "anonymous", source: "custom" };
}

function resolveFromNone(req: Request | IncomingMessage): ResolvedIdentity {
  const clientUserId = getHeader(req, "x-user-id");
  return {
    userId: clientUserId || "anonymous",
    source: "none",
  };
}

export function resolveIdentity(req: Request | IncomingMessage): ResolvedIdentity {
  const provider = detectAuthProvider();

  if (!_loggedOnce) {
    _loggedOnce = true;
    const details =
      provider === "proxy"
        ? "X-Forwarded-Email / X-Forwarded-User"
        : provider === "custom"
          ? `${process.env.AUTH_HEADER_EMAIL || "x-forwarded-email"} / ${process.env.AUTH_HEADER_USER || "x-forwarded-user"}`
          : "x-user-id (client-sent)";
    console.log(`[auth] Provider: ${provider} — reading: ${details}`);
  }

  switch (provider) {
    case "proxy":
      return resolveFromProxy(req);
    case "custom":
      return resolveFromCustom(req);
    case "none":
    default:
      return resolveFromNone(req);
  }
}

export function resolveUserId(req: Request | IncomingMessage): string {
  return resolveIdentity(req).userId;
}

export function isAuthenticated(req: Request | IncomingMessage): boolean {
  const identity = resolveIdentity(req);
  return identity.userId !== "anonymous" && identity.source !== "none";
}
