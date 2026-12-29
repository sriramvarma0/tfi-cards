import { describe, expect, it, vi } from "vitest";
import { isOriginAllowed, parseAllowedOrigins, type Env } from "./env";
import worker from "./index";

// Lightweight mock for `cloudflare:workers` so Worker routing can be tested in Node/Vitest.
vi.mock("cloudflare:workers", () => ({
  DurableObject: class MockDurableObject {
    protected ctx: unknown;
    protected env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

function createMockEnv(overrides: Partial<Env> = {}): Env {
  const stub = {
    fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/init")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { code: string; maxPlayers: number };
        return Response.json(
          {
            code: body.code,
            status: "waiting",
            maxPlayers: body.maxPlayers,
            createdAt: 1000,
            expiresAt: 2000,
          },
          { status: 201 }
        );
      }
      if (url.endsWith("/info")) {
        return Response.json(
          { error: "Room not found or expired.", code: "ROOM_NOT_FOUND" },
          { status: 404 }
        );
      }
      return new Response("Not found", { status: 404 });
    }),
  };

  return {
    ENVIRONMENT: "test",
    ALLOWED_ORIGINS: "http://localhost:5173,https://tfi-cards.pages.dev",
    GAME_ROOM: {
      idFromName: vi.fn((name: string) => ({ name })),
      get: vi.fn(() => stub),
    } as unknown as DurableObjectNamespace,
    ...overrides,
  };
}

describe("game-server env & CORS helpers", () => {
  it("parses allowed origins cleanly", () => {
    expect(parseAllowedOrigins("https://a.example/, https://b.example ")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });

  it("enforces origin allowlist", () => {
    const allowed = "http://localhost:5173,https://tfi-cards.pages.dev";
    expect(isOriginAllowed("http://localhost:5173", allowed, true)).toBe(true);
    expect(isOriginAllowed("https://evil.example", allowed, true)).toBe(false);
    expect(isOriginAllowed(null, allowed, false)).toBe(true);
    expect(isOriginAllowed(null, allowed, true)).toBe(false);
  });
});

describe("game-server Worker routes", () => {
  it("returns ok payload on GET /api/health", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("http://localhost:8787/api/health", {
        headers: { Origin: "http://localhost:5173" },
      }),
      env
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
    const data = (await res.json()) as { status: string; environment: string };
    expect(data.status).toBe("ok");
    expect(data.environment).toBe("test");
  });

  it("creates a room on POST /api/rooms with allowed origin", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("http://localhost:8787/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:5173",
        },
        body: JSON.stringify({}),
      }),
      env
    );

    expect(res.status).toBe(201);
    const data = (await res.json()) as { code: string; status: string; maxPlayers: number };
    expect(data.code).toHaveLength(6);
    expect(data.status).toBe("waiting");
    expect(data.maxPlayers).toBe(6);
  });

  it("rejects room creation from disallowed origins", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("http://localhost:8787/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://untrusted.example",
        },
        body: JSON.stringify({}),
      }),
      env
    );

    expect(res.status).toBe(403);
  });

  it("validates room code format on GET /api/rooms/:code", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("http://localhost:8787/api/rooms/BAD0"),
      env
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 for unknown routes", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("http://localhost:8787/api/does-not-exist"),
      env
    );
    expect(res.status).toBe(404);
  });
});
