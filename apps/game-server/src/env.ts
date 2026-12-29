export interface Env {
  GAME_ROOM: DurableObjectNamespace;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
}

export const SERVICE_NAME = "tfi-cards-game-server";
export const SERVICE_VERSION = "0.1.0";

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
}

/**
 * Returns true if the Origin header is allowed for HTTP CORS or WebSocket upgrades.
 * Requests without an Origin header (e.g., curl or server-to-server health checks)
 * are allowed for HTTP routes; browsers always send Origin on WebSocket upgrades.
 */
export function isOriginAllowed(
  originHeader: string | null,
  allowedOriginsRaw: string | undefined,
  requireOriginHeader = false
): boolean {
  if (!originHeader) {
    return !requireOriginHeader;
  }

  const normalized = originHeader.trim().replace(/\/+$/, "");
  const allowed = parseAllowedOrigins(allowedOriginsRaw);
  return allowed.includes(normalized);
}

export function buildCorsHeaders(
  originHeader: string | null,
  allowedOriginsRaw: string | undefined
): Headers {
  const headers = new Headers();
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Access-Control-Max-Age", "86400");

  if (originHeader && isOriginAllowed(originHeader, allowedOriginsRaw, true)) {
    headers.set("Access-Control-Allow-Origin", originHeader.trim().replace(/\/+$/, ""));
  }

  return headers;
}

export function jsonResponse(
  body: unknown,
  init: ResponseInit = {},
  corsHeaders?: Headers
): Response {
  const headers = new Headers(corsHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");

  if (init.headers) {
    const extra = new Headers(init.headers);
    extra.forEach((value, key) => headers.set(key, value));
  }

  return new Response(JSON.stringify(body), {
    ...init,
    headers,
  });
}

export function errorResponse(
  status: number,
  code: string,
  error: string,
  corsHeaders?: Headers
): Response {
  return jsonResponse({ error, code }, { status }, corsHeaders);
}
