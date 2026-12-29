import { DurableObject } from "cloudflare:workers";
import { DEFAULT_MAX_PLAYERS, ROOM_LIFECYCLE } from "@tfi-cards/game-engine";
import {
  ClientMessageSchema,
  NicknameSchema,
  type CreateRoomResponse,
  type PlayerSummary,
  type RoomCode,
  type RoomInfoResponse,
  type RoomSnapshot,
  type RoomStatus,
  type ServerMessage,
} from "@tfi-cards/shared-types";
import type { Env } from "./env";

const ROOM_META_KEY = "meta";
const MAX_MESSAGE_BYTES = 4096;
const ALARM_REFRESH_INTERVAL_MS = 10_000;

interface RoomMeta {
  code: RoomCode;
  status: RoomStatus;
  maxPlayers: number;
  hostPlayerId: string | null;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface SocketAttachment {
  playerId: string;
  nickname: string;
  joinedAt: number;
}

interface InitPayload {
  code: RoomCode;
  maxPlayers?: number;
}

/**
 * Authoritative room state manager backed by a SQLite Durable Object.
 * Uses the WebSocket Hibernation API so idle rooms incur minimal compute.
 */
export class GameRoom extends DurableObject<Env> {
  private readonly encoder = new TextEncoder();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/init") {
      return this.handleInit(request);
    }

    if (request.method === "GET" && url.pathname === "/info") {
      return this.handleInfo();
    }

    if (request.method === "GET" && url.pathname === "/ws") {
      return this.handleWebSocketUpgrade(request, url);
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    const meta = await this.getActiveMeta();
    if (!meta) {
      this.send(ws, {
        type: "error",
        code: "ROOM_EXPIRED",
        message: "This room has expired.",
      });
      this.safeClose(ws, 1000, "Room expired");
      return;
    }

    const attachment = this.getAttachment(ws);
    if (!attachment) {
      this.safeClose(ws, 1008, "Missing session state");
      return;
    }

    if (typeof message !== "string") {
      this.send(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Only UTF-8 JSON text messages are accepted.",
      });
      return;
    }

    if (this.encoder.encode(message).byteLength > MAX_MESSAGE_BYTES) {
      this.send(ws, {
        type: "error",
        code: "MESSAGE_TOO_LARGE",
        message: "Message exceeds maximum allowed size.",
      });
      return;
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(message);
    } catch {
      this.send(ws, {
        type: "error",
        code: "INVALID_JSON",
        message: "Message must be valid JSON.",
      });
      return;
    }

    const parsed = ClientMessageSchema.safeParse(rawJson);
    if (!parsed.success) {
      this.send(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Unsupported or invalid client message.",
      });
      return;
    }

    const now = Date.now();
    await this.touchActivity(meta, now);

    switch (parsed.data.type) {
      case "ping": {
        this.send(ws, {
          type: "pong",
          clientTime: parsed.data.clientTime,
          serverTime: now,
        });
        break;
      }
      case "leave": {
        await this.removePlayerSocket(ws, meta);
        this.safeClose(ws, 1000, "Left room");
        break;
      }
    }
  }

  override async webSocketClose(
    ws: WebSocket,
    code: number,
    _reason: string,
    _wasClean: boolean
  ): Promise<void> {
    const meta = await this.getActiveMeta();
    if (meta) {
      await this.removePlayerSocket(ws, meta);
    }
    this.safeClose(ws, code === 1005 || code === 1006 ? 1000 : code, "Closed");
  }

  override async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    const meta = await this.getActiveMeta();
    if (meta) {
      await this.removePlayerSocket(ws, meta);
    }
    this.safeClose(ws, 1011, "WebSocket error");
  }

  override async alarm(): Promise<void> {
    const meta = await this.ctx.storage.get<RoomMeta>(ROOM_META_KEY);
    if (!meta) {
      return;
    }

    const now = Date.now();
    if (now < meta.expiresAt) {
      // Stale alarm; re-arm for the latest expiration timestamp.
      await this.ctx.storage.setAlarm(meta.expiresAt);
      return;
    }

    // Room expired due to inactivity or completed-game grace period elapsed.
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, {
        type: "error",
        code: "ROOM_EXPIRED",
        message: "Room closed due to inactivity.",
      });
      this.safeClose(socket, 1000, "Room expired");
    }

    await this.ctx.storage.deleteAll();
  }

  private async handleInit(request: Request): Promise<Response> {
    const existing = await this.getActiveMeta();
    if (existing) {
      return Response.json(
        { error: "Room code already in use.", code: "ROOM_EXISTS" },
        { status: 409 }
      );
    }

    const payload = (await request.json()) as InitPayload;
    const now = Date.now();
    const maxPlayers = payload.maxPlayers ?? DEFAULT_MAX_PLAYERS;
    const expiresAt = now + ROOM_LIFECYCLE.EMPTY_ROOM_TIMEOUT_MS;

    const meta: RoomMeta = {
      code: payload.code,
      status: "waiting",
      maxPlayers,
      hostPlayerId: null,
      createdAt: now,
      lastActivityAt: now,
      expiresAt,
    };

    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.setAlarm(expiresAt);

    const responseBody: CreateRoomResponse = {
      code: meta.code,
      status: meta.status,
      maxPlayers: meta.maxPlayers,
      createdAt: meta.createdAt,
      expiresAt: meta.expiresAt,
    };

    return Response.json(responseBody, { status: 201 });
  }

  private async handleInfo(): Promise<Response> {
    const meta = await this.getActiveMeta();
    if (!meta) {
      return Response.json(
        { error: "Room not found or expired.", code: "ROOM_NOT_FOUND" },
        { status: 404 }
      );
    }

    const players = this.collectPlayers(meta);
    const body: RoomInfoResponse = {
      code: meta.code,
      status: meta.status,
      playerCount: players.length,
      maxPlayers: meta.maxPlayers,
      createdAt: meta.createdAt,
      expiresAt: meta.expiresAt,
    };

    return Response.json(body, { status: 200 });
  }

  private async handleWebSocketUpgrade(
    request: Request,
    url: URL
  ): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    const rejectWithSocketError = (
      code: string,
      message: string,
      closeCode: number
    ): Response => {
      server.accept();
      this.send(server, { type: "error", code, message });
      this.safeClose(server, closeCode, message);
      return new Response(null, { status: 101, webSocket: client });
    };

    const meta = await this.getActiveMeta();
    if (!meta) {
      return rejectWithSocketError(
        "ROOM_NOT_FOUND",
        "Room not found or has expired.",
        4004
      );
    }

    const nicknameResult = NicknameSchema.safeParse(
      url.searchParams.get("nickname") ?? ""
    );
    if (!nicknameResult.success) {
      const reason =
        nicknameResult.error.issues[0]?.message ?? "Invalid nickname.";
      return rejectWithSocketError("INVALID_NICKNAME", reason, 4000);
    }

    const currentPlayers = this.collectPlayers(meta);
    if (currentPlayers.length >= meta.maxPlayers) {
      return rejectWithSocketError(
        "ROOM_FULL",
        `Room is full (maximum ${meta.maxPlayers} players).`,
        4003
      );
    }

    const nicknameLower = nicknameResult.data.toLowerCase();
    if (
      currentPlayers.some((p) => p.nickname.toLowerCase() === nicknameLower)
    ) {
      return rejectWithSocketError(
        "NICKNAME_TAKEN",
        "That nickname is already taken in this room.",
        4009
      );
    }

    const now = Date.now();
    const playerId = crypto.randomUUID();
    const attachment: SocketAttachment = {
      playerId,
      nickname: nicknameResult.data,
      joinedAt: now,
    };

    if (!meta.hostPlayerId || currentPlayers.length === 0) {
      meta.hostPlayerId = playerId;
    }

    meta.lastActivityAt = now;
    meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;

    this.ctx.acceptWebSocket(server, [playerId]);
    server.serializeAttachment(attachment);

    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.setAlarm(meta.expiresAt);

    const snapshot = this.buildSnapshot(meta);
    const joinedPlayer: PlayerSummary = {
      id: playerId,
      nickname: attachment.nickname,
      isHost: meta.hostPlayerId === playerId,
      joinedAt: now,
    };

    this.send(server, {
      type: "welcome",
      playerId,
      room: snapshot,
    });

    this.broadcast(
      {
        type: "player_event",
        event: "joined",
        player: joinedPlayer,
        timestamp: now,
      },
      playerId
    );
    this.broadcast({ type: "room_state", room: snapshot }, playerId);

    return new Response(null, { status: 101, webSocket: client });
  }

  private async getActiveMeta(): Promise<RoomMeta | null> {
    const meta = await this.ctx.storage.get<RoomMeta>(ROOM_META_KEY);
    if (!meta) return null;
    if (Date.now() >= meta.expiresAt) {
      await this.ctx.storage.deleteAll();
      return null;
    }
    return meta;
  }

  private async touchActivity(meta: RoomMeta, now: number): Promise<void> {
    if (now - meta.lastActivityAt < ALARM_REFRESH_INTERVAL_MS) {
      return;
    }

    meta.lastActivityAt = now;
    meta.expiresAt =
      now +
      (meta.status === "completed"
        ? ROOM_LIFECYCLE.COMPLETED_GAME_CLEANUP_MS
        : ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS);

    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.setAlarm(meta.expiresAt);
  }

  private async removePlayerSocket(
    closingSocket: WebSocket,
    meta: RoomMeta
  ): Promise<void> {
    const attachment = this.getAttachment(closingSocket);
    if (!attachment) return;

    const remainingPlayers = this.collectPlayers(meta, attachment.playerId);
    const wasHost = meta.hostPlayerId === attachment.playerId;

    if (remainingPlayers.length === 0) {
      meta.hostPlayerId = null;
      meta.expiresAt = Date.now() + ROOM_LIFECYCLE.EMPTY_ROOM_TIMEOUT_MS;
    } else if (wasHost) {
      meta.hostPlayerId = remainingPlayers[0]!.id;
      meta.expiresAt = Date.now() + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;
    }

    meta.lastActivityAt = Date.now();
    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.setAlarm(meta.expiresAt);

    const snapshot = this.buildSnapshot(meta, attachment.playerId);
    const leftPlayer: PlayerSummary = {
      id: attachment.playerId,
      nickname: attachment.nickname,
      isHost: wasHost,
      joinedAt: attachment.joinedAt,
    };

    this.broadcast(
      {
        type: "player_event",
        event: "left",
        player: leftPlayer,
        timestamp: meta.lastActivityAt,
      },
      attachment.playerId
    );
    this.broadcast({ type: "room_state", room: snapshot }, attachment.playerId);
  }

  private collectPlayers(
    meta: RoomMeta,
    excludePlayerId?: string
  ): PlayerSummary[] {
    const players: PlayerSummary[] = [];

    for (const socket of this.ctx.getWebSockets()) {
      const attachment = this.getAttachment(socket);
      if (!attachment) continue;
      if (excludePlayerId && attachment.playerId === excludePlayerId) continue;

      players.push({
        id: attachment.playerId,
        nickname: attachment.nickname,
        isHost: attachment.playerId === meta.hostPlayerId,
        joinedAt: attachment.joinedAt,
      });
    }

    players.sort((a, b) => a.joinedAt - b.joinedAt);
    return players;
  }

  private buildSnapshot(
    meta: RoomMeta,
    excludePlayerId?: string
  ): RoomSnapshot {
    const players = this.collectPlayers(meta, excludePlayerId);
    return {
      code: meta.code,
      status: meta.status,
      maxPlayers: meta.maxPlayers,
      hostPlayerId: meta.hostPlayerId,
      players,
      createdAt: meta.createdAt,
      lastActivityAt: meta.lastActivityAt,
      expiresAt: meta.expiresAt,
    };
  }

  private getAttachment(ws: WebSocket): SocketAttachment | null {
    const raw = ws.deserializeAttachment() as SocketAttachment | null;
    if (!raw || typeof raw.playerId !== "string") {
      return null;
    }
    return raw;
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Socket already closed or closing.
    }
  }

  private broadcast(message: ServerMessage, excludePlayerId?: string): void {
    const encoded = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (excludePlayerId) {
        const attachment = this.getAttachment(socket);
        if (attachment?.playerId === excludePlayerId) continue;
      }
      try {
        socket.send(encoded);
      } catch {
        // Ignore sockets that closed concurrently.
      }
    }
  }

  private safeClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason.slice(0, 120));
    } catch {
      // Socket may already be closed.
    }
  }
}
