import {
  DEFAULT_MAX_PLAYERS,
  generateRoomCode,
  parseRoomCode,
} from "@tfi-cards/game-engine";
import {
  CreateRoomRequestSchema,
  EchoPingSchema,
  type HealthResponse,
} from "@tfi-cards/shared-types";
import {
  buildCorsHeaders,
  errorResponse,
  isOriginAllowed,
  jsonResponse,
  SERVICE_NAME,
  SERVICE_VERSION,
  type Env,
} from "./env";

export { GameRoom } from "./room";

const MAX_ROOM_CREATE_ATTEMPTS = 5;
const MAX_ECHO_MESSAGE_BYTES = 1024;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const corsHeaders = buildCorsHeaders(origin, env.ALLOWED_ORIGINS);

    if (request.method === "OPTIONS") {
      if (origin && !isOriginAllowed(origin, env.ALLOWED_ORIGINS, true)) {
        return errorResponse(403, "ORIGIN_FORBIDDEN", "Origin is not allowed.");
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        const health: HealthResponse = {
          status: "ok",
          service: SERVICE_NAME,
          environment: env.ENVIRONMENT || "development",
          version: SERVICE_VERSION,
          timestamp: new Date().toISOString(),
        };
        return jsonResponse(health, { status: 200 }, corsHeaders);
      }

      if (request.method === "POST" && url.pathname === "/api/rooms") {
        if (origin && !isOriginAllowed(origin, env.ALLOWED_ORIGINS, true)) {
          return errorResponse(
            403,
            "ORIGIN_FORBIDDEN",
            "Origin is not allowed.",
            corsHeaders
          );
        }
        return await handleCreateRoom(request, env, corsHeaders);
      }

      const roomInfoMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)$/);
      if (request.method === "GET" && roomInfoMatch?.[1]) {
        return await handleGetRoom(roomInfoMatch[1], env, corsHeaders);
      }

      if (request.method === "GET" && url.pathname === "/ws/echo") {
        return handleEchoWebSocket(request, env, origin);
      }

      const roomWsMatch = url.pathname.match(/^\/ws\/rooms\/([^/]+)$/);
      if (request.method === "GET" && roomWsMatch?.[1]) {
        return await handleRoomWebSocket(request, url, roomWsMatch[1], env, origin);
      }

      return errorResponse(
        404,
        "NOT_FOUND",
        `Route not found: ${request.method} ${url.pathname}`,
        corsHeaders
      );
    } catch (error) {
      console.error("Unhandled worker error", error);
      return errorResponse(
        500,
        "INTERNAL_ERROR",
        "An unexpected server error occurred.",
        corsHeaders
      );
    }
  },
} satisfies ExportedHandler<Env>;

async function handleCreateRoom(
  request: Request,
  env: Env,
  corsHeaders: Headers
): Promise<Response> {
  let maxPlayers = DEFAULT_MAX_PLAYERS;

  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    let rawBody: unknown;
    try {
      const text = await request.text();
      rawBody = text.trim() ? JSON.parse(text) : undefined;
    } catch {
      return errorResponse(
        400,
        "INVALID_JSON",
        "Request body must be valid JSON.",
        corsHeaders
      );
    }

    const parsed = CreateRoomRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorResponse(
        400,
        "INVALID_REQUEST",
        parsed.error.issues[0]?.message ?? "Invalid room configuration.",
        corsHeaders
      );
    }
    if (parsed.data?.maxPlayers) {
      maxPlayers = parsed.data.maxPlayers;
    }
  }

  for (let attempt = 0; attempt < MAX_ROOM_CREATE_ATTEMPTS; attempt++) {
    const code = generateRoomCode();
    const id = env.GAME_ROOM.idFromName(code);
    const stub = env.GAME_ROOM.get(id);

    const doResponse = await stub.fetch("https://internal/init", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, maxPlayers }),
    });

    if (doResponse.status === 409) {
      continue;
    }

    const body = await doResponse.json();
    return jsonResponse(body, { status: doResponse.status }, corsHeaders);
  }

  return errorResponse(
    503,
    "ROOM_CODE_EXHAUSTED",
    "Could not allocate a unique room code. Please try again.",
    corsHeaders
  );
}

async function handleGetRoom(
  rawCode: string,
  env: Env,
  corsHeaders: Headers
): Promise<Response> {
  const code = parseRoomCode(decodeURIComponent(rawCode));
  if (!code) {
    return errorResponse(
      400,
      "INVALID_ROOM_CODE",
      "Room code format is invalid.",
      corsHeaders
    );
  }

  const id = env.GAME_ROOM.idFromName(code);
  const stub = env.GAME_ROOM.get(id);
  const doResponse = await stub.fetch("https://internal/info", {
    method: "GET",
  });

  const body = await doResponse.json();
  return jsonResponse(body, { status: doResponse.status }, corsHeaders);
}

async function handleRoomWebSocket(
  request: Request,
  url: URL,
  rawCode: string,
  env: Env,
  origin: string | null
): Promise<Response> {
  if (origin && !isOriginAllowed(origin, env.ALLOWED_ORIGINS, true)) {
    return errorResponse(403, "ORIGIN_FORBIDDEN", "Origin is not allowed.");
  }

  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected Upgrade: websocket", { status: 426 });
  }

  const code = parseRoomCode(decodeURIComponent(rawCode));
  if (!code) {
    return errorResponse(
      400,
      "INVALID_ROOM_CODE",
      "Room code format is invalid."
    );
  }

  const id = env.GAME_ROOM.idFromName(code);
  const stub = env.GAME_ROOM.get(id);
  const forwardUrl = new URL("https://internal/ws");
  forwardUrl.search = url.search;

  return stub.fetch(
    new Request(forwardUrl.toString(), {
      method: "GET",
      headers: request.headers,
    })
  );
}

/**
 * Lightweight stateless WebSocket endpoint for verifying real-time connectivity
 * without allocating a Durable Object room.
 */
function handleEchoWebSocket(
  request: Request,
  env: Env,
  origin: string | null
): Response {
  if (origin && !isOriginAllowed(origin, env.ALLOWED_ORIGINS, true)) {
    return errorResponse(403, "ORIGIN_FORBIDDEN", "Origin is not allowed.");
  }

  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected Upgrade: websocket", { status: 426 });
  }

  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  const encoder = new TextEncoder();

  server.accept();
  server.send(
    JSON.stringify({
      type: "connected",
      service: SERVICE_NAME,
      serverTime: Date.now(),
    })
  );

  server.addEventListener("message", (event) => {
    if (typeof event.data !== "string") {
      server.send(
        JSON.stringify({ type: "error", message: "Expected UTF-8 text." })
      );
      return;
    }

    if (encoder.encode(event.data).byteLength > MAX_ECHO_MESSAGE_BYTES) {
      server.send(
        JSON.stringify({ type: "error", message: "Message too large." })
      );
      return;
    }

    try {
      const parsedJson: unknown = JSON.parse(event.data);
      const ping = EchoPingSchema.safeParse(parsedJson);
      if (ping.success) {
        server.send(
          JSON.stringify({
            type: "pong",
            clientTime: ping.data.clientTime,
            serverTime: Date.now(),
          })
        );
        return;
      }
    } catch {
      // Plain text echo fallback for simple WebSocket test tools.
    }

    server.send(
      JSON.stringify({
        type: "echo",
        payload: event.data,
        serverTime: Date.now(),
      })
    );
  });

  server.addEventListener("error", () => {
    try {
      server.close(1011, "WebSocket error");
    } catch {
      // Already closed.
    }
  });

  return new Response(null, { status: 101, webSocket: client });
}
