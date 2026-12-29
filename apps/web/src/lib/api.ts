import {
  ApiErrorSchema,
  CreateRoomResponseSchema,
  HealthResponseSchema,
  RoomInfoResponseSchema,
  type CreateRoomResponse,
  type HealthResponse,
  type RoomInfoResponse,
} from "@tfi-cards/shared-types";

const DEFAULT_GAME_SERVER_URL = "http://localhost:8787";

export function getGameServerUrl(): string {
  const configured = import.meta.env.VITE_GAME_SERVER_URL;
  const base =
    typeof configured === "string" && configured.trim().length > 0
      ? configured.trim()
      : DEFAULT_GAME_SERVER_URL;
  return base.replace(/\/+$/, "");
}

export function buildWebSocketUrl(path: string, params?: Record<string, string>): string {
  const url = new URL(path, getGameServerUrl());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

async function readApiError(response: Response): Promise<string> {
  try {
    const raw: unknown = await response.json();
    const parsed = ApiErrorSchema.safeParse(raw);
    if (parsed.success) {
      return parsed.data.error;
    }
  } catch {
    // Fall through to status text.
  }
  return `Request failed (${response.status})`;
}

export async function fetchHealth(): Promise<{
  health: HealthResponse;
  latencyMs: number;
}> {
  const start = performance.now();
  const response = await fetch(`${getGameServerUrl()}/api/health`, {
    method: "GET",
  });
  const latencyMs = Math.round(performance.now() - start);

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const raw: unknown = await response.json();
  const parsed = HealthResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Server returned an unexpected health payload.");
  }

  return { health: parsed.data, latencyMs };
}

export async function createRoom(): Promise<CreateRoomResponse> {
  const response = await fetch(`${getGameServerUrl()}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const raw: unknown = await response.json();
  const parsed = CreateRoomResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Server returned an invalid room creation response.");
  }

  return parsed.data;
}

export async function fetchRoomInfo(code: string): Promise<RoomInfoResponse> {
  const response = await fetch(
    `${getGameServerUrl()}/api/rooms/${encodeURIComponent(code)}`,
    { method: "GET" }
  );

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  const raw: unknown = await response.json();
  const parsed = RoomInfoResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Server returned an invalid room info payload.");
  }

  return parsed.data;
}
