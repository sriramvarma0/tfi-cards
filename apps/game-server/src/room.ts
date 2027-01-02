import { DurableObject } from "cloudflare:workers";
import {
  DEFAULT_MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  ROOM_LIFECYCLE,
  applyDrawCard,
  applyPlayCard,
  chooseBotMove,
  createNewGame,
  removePlayerFromGame,
  toPublicGameState,
  type ServerGameState,
} from "@tfi-cards/game-engine";
import {
  CLASSIC_52_CARDS,
  MOVIES,
  RELATIONSHIP_INDEX,
  indexByMovieId,
} from "@tfi-cards/movie-data/server";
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
const ROOM_GAME_KEY = "game";
const MAX_MESSAGE_BYTES = 4096;
const ALARM_REFRESH_INTERVAL_MS = 10_000;
const WAITING_SEAT_HOLD_MS = 2 * 60 * 1000;
const BOT_THINK_DELAY_MS = 650;
const MAX_BOT_CHAIN = 8;

const DECK_CARD_IDS = CLASSIC_52_CARDS.map((card) => card.cardId);
const MOVIES_BY_ID = indexByMovieId(MOVIES);
const BOT_NAME_POOL = [
  "SSR Bot",
  "Mega Bot",
  "Rebel Bot",
  "Icon Bot",
  "DSP Bot",
  "Brahmanandam Bot",
] as const;

interface BotEntry {
  id: string;
  nickname: string;
  joinedAt: number;
}

interface DisconnectedSeat {
  playerId: string;
  nickname: string;
  joinedAt: number;
  disconnectedAt: number;
}

interface RoomMeta {
  code: RoomCode;
  status: RoomStatus;
  maxPlayers: number;
  hostPlayerId: string | null;
  bots?: BotEntry[];
  disconnectedSeats?: Record<string, DisconnectedSeat>;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface SocketAttachment {
  playerId: string;
  nickname: string;
  joinedAt: number;
  sessionId?: string;
  socketInstanceId?: string;
}

const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

function normalizeNicknameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

interface InitPayload {
  code: RoomCode;
  maxPlayers?: number;
}

/**
 * Authoritative room and game state manager backed by a SQLite Durable Object.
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
    try {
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
          await this.removePlayerSocket(ws, meta, true);
          this.safeClose(ws, 1000, "Left room");
          break;
        }
        case "add_bot": {
          await this.handleAddBot(ws, attachment, meta, now);
          break;
        }
        case "remove_bot": {
          await this.handleRemoveBot(ws, attachment, meta, parsed.data.botId, now);
          break;
        }
        case "start_game": {
          await this.handleStartGame(ws, attachment, meta, now);
          break;
        }
        case "play_card": {
          await this.handlePlayCard(
            ws,
            attachment,
            meta,
            parsed.data.cardId,
            parsed.data.movieId,
            now
          );
          break;
        }
        case "draw_card": {
          await this.handleDrawCard(ws, attachment, meta, now);
          break;
        }
      }
    } catch (error) {
      console.error("Unhandled WebSocket message error", error);
      this.send(ws, {
        type: "error",
        code: "INTERNAL_ERROR",
        message: "Server hit a temporary error handling that action. Please try again.",
      });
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
    if (now >= meta.expiresAt) {
      for (const socket of this.ctx.getWebSockets()) {
        this.send(socket, {
          type: "error",
          code: "ROOM_EXPIRED",
          message: "Room closed due to inactivity.",
        });
        this.safeClose(socket, 1000, "Room expired");
      }

      await this.ctx.storage.deleteAll();
      return;
    }

    // Enforce the 50-second turn timer authoritatively on the server.
    if (meta.status === "in_progress") {
      const game = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
      if (game && game.phase === "playing" && game.turnExpiresAt && now >= game.turnExpiresAt) {
        const turnPlayerId = game.turnOrder[game.turnIndex];
        if (turnPlayerId) {
          const result = applyDrawCard(game, turnPlayerId, now);
          if (result.ok) {
            const nextGame = result.state;
            await this.persistGameTransition(meta, nextGame, now);
            for (const socket of this.ctx.getWebSockets(turnPlayerId)) {
              this.send(socket, {
                type: "hand_state",
                hand: nextGame.hands[turnPlayerId] ?? [],
              });
            }
            this.broadcast({ type: "game_state", game: toPublicGameState(nextGame) });
            await this.runBotTurnsIfNeeded(meta, nextGame);
            return;
          }
        }
      }
      await this.scheduleNextAlarm(meta, game ?? null);
      return;
    }

    await this.ctx.storage.setAlarm(meta.expiresAt);
  }

  private async handleAddBot(
    ws: WebSocket,
    attachment: SocketAttachment,
    meta: RoomMeta,
    now: number
  ): Promise<void> {
    if (meta.hostPlayerId !== attachment.playerId) {
      this.send(ws, {
        type: "error",
        code: "HOST_ONLY",
        message: "Only the room host can add bots.",
      });
      return;
    }

    if (meta.status === "in_progress") {
      this.send(ws, {
        type: "error",
        code: "GAME_IN_PROGRESS",
        message: "Cannot add bots while a round is in progress.",
      });
      return;
    }

    const players = this.collectPlayers(meta);
    if (players.length >= meta.maxPlayers) {
      this.send(ws, {
        type: "error",
        code: "ROOM_FULL",
        message: `Room is full (maximum ${meta.maxPlayers} players).`,
      });
      return;
    }

    const usedNames = new Set(players.map((p) => normalizeNicknameKey(p.nickname)));
    const nickname =
      BOT_NAME_POOL.find((name) => !usedNames.has(normalizeNicknameKey(name))) ??
      `Bot ${players.length + 1}`;

    const bot: BotEntry = {
      id: `bot_${crypto.randomUUID().slice(0, 8)}`,
      nickname,
      joinedAt: now,
    };

    meta.bots = [...(meta.bots ?? []), bot];
    meta.lastActivityAt = now;
    meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;
    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.setAlarm(meta.expiresAt);

    const botSummary: PlayerSummary = {
      id: bot.id,
      nickname: bot.nickname,
      isHost: false,
      isBot: true,
      joinedAt: bot.joinedAt,
    };

    this.broadcast({
      type: "player_event",
      event: "joined",
      player: botSummary,
      timestamp: now,
    });
    this.broadcast({ type: "room_state", room: this.buildSnapshot(meta) });
  }

  private async handleRemoveBot(
    ws: WebSocket,
    attachment: SocketAttachment,
    meta: RoomMeta,
    botId: string,
    now: number
  ): Promise<void> {
    if (meta.hostPlayerId !== attachment.playerId) {
      this.send(ws, {
        type: "error",
        code: "HOST_ONLY",
        message: "Only the room host can remove bots.",
      });
      return;
    }

    if (meta.status === "in_progress") {
      this.send(ws, {
        type: "error",
        code: "GAME_IN_PROGRESS",
        message: "Cannot remove bots while a round is in progress.",
      });
      return;
    }

    const bots = meta.bots ?? [];
    const target = bots.find((b) => b.id === botId);
    if (!target) return;

    meta.bots = bots.filter((b) => b.id !== botId);
    meta.lastActivityAt = now;
    await this.ctx.storage.put(ROOM_META_KEY, meta);

    this.broadcast({
      type: "player_event",
      event: "left",
      player: {
        id: target.id,
        nickname: target.nickname,
        isHost: false,
        isBot: true,
        joinedAt: target.joinedAt,
      },
      timestamp: now,
    });
    this.broadcast({ type: "room_state", room: this.buildSnapshot(meta) });
  }

  private async handleStartGame(
    ws: WebSocket,
    attachment: SocketAttachment,
    meta: RoomMeta,
    now: number
  ): Promise<void> {
    if (meta.hostPlayerId !== attachment.playerId) {
      this.send(ws, {
        type: "error",
        code: "HOST_ONLY",
        message: "Only the room host can start the game.",
      });
      return;
    }

    if (meta.status === "in_progress") {
      this.send(ws, {
        type: "error",
        code: "GAME_IN_PROGRESS",
        message: "A round is already in progress.",
      });
      return;
    }

    const players = this.collectPlayers(meta);
    if (players.length < MIN_PLAYERS_TO_START) {
      this.send(ws, {
        type: "error",
        code: "NOT_ENOUGH_PLAYERS",
        message: `At least ${MIN_PLAYERS_TO_START} players (or add a bot) are needed to start.`,
      });
      return;
    }

    const previousGame = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
    const roundNumber = previousGame ? previousGame.roundNumber + 1 : 1;

    const game = createNewGame({
      players: players.map((p) => ({ id: p.id, nickname: p.nickname })),
      deckCardIds: DECK_CARD_IDS,
      roundNumber,
      now,
    });

    meta.status = "in_progress";
    meta.disconnectedSeats = {};
    meta.lastActivityAt = now;
    meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;

    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.put(ROOM_GAME_KEY, game);
    await this.scheduleNextAlarm(meta, game);

    this.broadcast({ type: "room_state", room: this.buildSnapshot(meta) });
    this.broadcast({ type: "game_state", game: toPublicGameState(game) });
    this.sendAllPrivateHands(game);

    await this.runBotTurnsIfNeeded(meta, game);
  }

  private async handlePlayCard(
    ws: WebSocket,
    attachment: SocketAttachment,
    meta: RoomMeta,
    cardId: string,
    movieId: string,
    now: number
  ): Promise<void> {
    const game = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
    if (!game || meta.status !== "in_progress") {
      this.send(ws, {
        type: "move_rejected",
        cardId,
        movieId,
        code: "GAME_NOT_ACTIVE",
        message: "No active round right now.",
      });
      return;
    }

    const result = applyPlayCard(
      game,
      attachment.playerId,
      cardId,
      movieId,
      RELATIONSHIP_INDEX,
      MOVIES_BY_ID,
      now
    );

    if (!result.ok) {
      // Wrong movie guesses or unconnected cards draw 1 penalty card and pass the turn
      // (without letting the player retry freely on the play form).
      if (
        result.code === "WRONG_MOVIE" ||
        result.code === "NO_CONNECTION" ||
        result.code === "UNKNOWN_MOVIE"
      ) {
        const penalty = applyDrawCard(game, attachment.playerId, now);
        if (!penalty.ok) {
          this.send(ws, {
            type: "move_rejected",
            cardId,
            movieId,
            code: penalty.code,
            message: penalty.message,
          });
          return;
        }

        const attemptedMovie = MOVIES_BY_ID.get(movieId);
        const attemptedTitle = attemptedMovie
          ? attemptedMovie.title
          : movieId.startsWith("unlisted:")
            ? movieId.slice("unlisted:".length).trim().slice(0, 80) || null
            : null;
        const penaltyMove = {
          ...penalty.move,
          fromCardId: game.activeCardId,
          toCardId: cardId,
          movieId: attemptedMovie?.movieId ?? null,
          movieTitle: attemptedTitle,
          movieYear: attemptedMovie?.releaseYear ?? null,
          wrongGuess: true,
        };
        const nextGame: ServerGameState = {
          ...penalty.state,
          lastMove: penaltyMove,
          recentMoves: [
            penaltyMove,
            ...penalty.state.recentMoves.slice(1),
          ],
        };

        await this.persistGameTransition(meta, nextGame, now);
        this.send(ws, {
          type: "hand_state",
          hand: nextGame.hands[attachment.playerId] ?? [],
        });
        this.broadcast({ type: "game_state", game: toPublicGameState(nextGame) });
        await this.runBotTurnsIfNeeded(meta, nextGame);
        return;
      }

      this.send(ws, {
        type: "move_rejected",
        cardId,
        movieId,
        code: result.code,
        message: result.message,
      });
      return;
    }

    const nextGame = result.state;
    await this.persistGameTransition(meta, nextGame, now);

    this.send(ws, {
      type: "hand_state",
      hand: nextGame.hands[attachment.playerId] ?? [],
    });
    this.broadcast({ type: "game_state", game: toPublicGameState(nextGame) });

    if (nextGame.phase === "completed") {
      this.broadcast({ type: "room_state", room: this.buildSnapshot(meta) });
      return;
    }

    await this.runBotTurnsIfNeeded(meta, nextGame);
  }

  private async handleDrawCard(
    ws: WebSocket,
    attachment: SocketAttachment,
    meta: RoomMeta,
    now: number
  ): Promise<void> {
    const game = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
    if (!game || meta.status !== "in_progress") {
      this.send(ws, {
        type: "error",
        code: "GAME_NOT_ACTIVE",
        message: "No active round right now.",
      });
      return;
    }

    const result = applyDrawCard(game, attachment.playerId, now);
    if (!result.ok) {
      this.send(ws, {
        type: "error",
        code: result.code,
        message: result.message,
      });
      return;
    }

    const nextGame = result.state;
    await this.persistGameTransition(meta, nextGame, now);

    this.send(ws, {
      type: "hand_state",
      hand: nextGame.hands[attachment.playerId] ?? [],
    });
    this.broadcast({ type: "game_state", game: toPublicGameState(nextGame) });

    await this.runBotTurnsIfNeeded(meta, nextGame);
  }

  private async runBotTurnsIfNeeded(
    meta: RoomMeta,
    initialGame: ServerGameState
  ): Promise<void> {
    let currentGame = initialGame;
    const botIds = new Set((meta.bots ?? []).map((b) => b.id));
    if (botIds.size === 0) return;

    for (let step = 0; step < MAX_BOT_CHAIN; step++) {
      if (currentGame.phase !== "playing") break;
      const turnPlayerId = currentGame.turnOrder[currentGame.turnIndex];
      if (!turnPlayerId || !botIds.has(turnPlayerId)) break;

      await new Promise((resolve) => setTimeout(resolve, BOT_THINK_DELAY_MS));

      // Re-check persisted state in case a human left during the brief pause.
      const freshMeta = await this.getActiveMeta();
      const freshGame = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
      if (!freshMeta || !freshGame || freshGame.phase !== "playing") break;
      if (freshGame.turnOrder[freshGame.turnIndex] !== turnPlayerId) break;

      const now = Date.now();
      const choice = chooseBotMove(freshGame, turnPlayerId, RELATIONSHIP_INDEX);
      const result = choice
        ? applyPlayCard(
            freshGame,
            turnPlayerId,
            choice.cardId,
            choice.movieId,
            RELATIONSHIP_INDEX,
            MOVIES_BY_ID,
            now
          )
        : applyDrawCard(freshGame, turnPlayerId, now);

      if (!result.ok) {
        console.error("Bot move failed unexpectedly", {
          turnPlayerId,
          choice,
          code: result.code,
          message: result.message,
        });
        break;
      }

      currentGame = result.state;
      await this.persistGameTransition(freshMeta, currentGame, now);
      this.broadcast({ type: "game_state", game: toPublicGameState(currentGame) });

      if (currentGame.phase === "completed") {
        this.broadcast({ type: "room_state", room: this.buildSnapshot(freshMeta) });
        break;
      }
    }
  }

  private async persistGameTransition(
    meta: RoomMeta,
    nextGame: ServerGameState,
    now: number
  ): Promise<void> {
    meta.lastActivityAt = now;
    if (nextGame.phase === "completed") {
      meta.status = "completed";
      meta.expiresAt = now + ROOM_LIFECYCLE.COMPLETED_GAME_CLEANUP_MS;
    } else {
      meta.status = "in_progress";
      meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;
    }

    await this.ctx.storage.put(ROOM_META_KEY, meta);
    await this.ctx.storage.put(ROOM_GAME_KEY, nextGame);
    await this.scheduleNextAlarm(meta, nextGame);
  }

  private async scheduleNextAlarm(
    meta: RoomMeta,
    game: ServerGameState | null
  ): Promise<void> {
    const turnAt =
      meta.status === "in_progress" &&
      game &&
      game.phase === "playing" &&
      typeof game.turnExpiresAt === "number"
        ? game.turnExpiresAt
        : null;
    const nextAlarm = turnAt !== null ? Math.min(meta.expiresAt, turnAt) : meta.expiresAt;
    await this.ctx.storage.setAlarm(nextAlarm);
  }

  private sendAllPrivateHands(game: ServerGameState): void {
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = this.getAttachment(socket);
      if (!attachment) continue;
      const hand = game.hands[attachment.playerId];
      if (!hand) continue;
      this.send(socket, { type: "hand_state", hand });
    }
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
      bots: [],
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

    const rawSessionId = url.searchParams.get("sessionId");
    const sessionId =
      rawSessionId && SESSION_ID_REGEX.test(rawSessionId) ? rawSessionId : undefined;

    // 1. Check for a matching session on ANY live socket (handles F5 refresh race where
    //    the new socket opens before the old dead socket finishes closing) or a held seat.
    let staleSocketToClose: WebSocket | null = null;
    let matchedSeat: { playerId: string; nickname: string; joinedAt: number } | null = null;

    if (sessionId) {
      for (const existingSocket of this.ctx.getWebSockets()) {
        const existingAtt = this.getAttachment(existingSocket);
        if (existingAtt?.sessionId === sessionId) {
          staleSocketToClose = existingSocket;
          matchedSeat = {
            playerId: existingAtt.playerId,
            nickname: existingAtt.nickname,
            joinedAt: existingAtt.joinedAt,
          };
          break;
        }
      }
      if (!matchedSeat && meta.disconnectedSeats?.[sessionId]) {
        const held = meta.disconnectedSeats[sessionId];
        const isExpiredWaitingSeat =
          meta.status === "waiting" && Date.now() - held.disconnectedAt > WAITING_SEAT_HOLD_MS;
        if (!isExpiredWaitingSeat) {
          matchedSeat = {
            playerId: held.playerId,
            nickname: held.nickname,
            joinedAt: held.joinedAt,
          };
        }
      }
    }

    if (matchedSeat && sessionId) {
      const now = Date.now();
      const restoredAttachment: SocketAttachment = {
        playerId: matchedSeat.playerId,
        nickname: matchedSeat.nickname,
        joinedAt: matchedSeat.joinedAt,
        sessionId,
        socketInstanceId: crypto.randomUUID(),
      };

      const nextDisconnected = { ...(meta.disconnectedSeats ?? {}) };
      delete nextDisconnected[sessionId];
      meta.disconnectedSeats = nextDisconnected;
      if (!meta.hostPlayerId) {
        meta.hostPlayerId = matchedSeat.playerId;
      }
      meta.lastActivityAt = now;
      meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;

      this.ctx.acceptWebSocket(server, [matchedSeat.playerId]);
      server.serializeAttachment(restoredAttachment);

      // Safely retire the stale socket after registering the new one so its close event is ignored.
      if (staleSocketToClose) {
        this.safeClose(staleSocketToClose, 1000, "Replaced by reconnect");
      }

      const existingGame = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
      await this.ctx.storage.put(ROOM_META_KEY, meta);
      await this.scheduleNextAlarm(meta, existingGame ?? null);

      const snapshot = this.buildSnapshot(meta);
      this.send(server, {
        type: "welcome",
        playerId: matchedSeat.playerId,
        room: snapshot,
      });

      if (existingGame) {
        this.send(server, {
          type: "game_state",
          game: toPublicGameState(existingGame),
        });
        const myHand = existingGame.hands[matchedSeat.playerId];
        if (myHand) {
          this.send(server, { type: "hand_state", hand: myHand });
        }
      }

      this.broadcast({ type: "room_state", room: snapshot }, matchedSeat.playerId);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (meta.status === "in_progress") {
      return rejectWithSocketError(
        "GAME_IN_PROGRESS",
        "A round is already in progress. Join after it finishes.",
        4008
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

    const nicknameKey = normalizeNicknameKey(nicknameResult.data);
    if (
      currentPlayers.some((p) => normalizeNicknameKey(p.nickname) === nicknameKey)
    ) {
      return rejectWithSocketError(
        "NICKNAME_TAKEN",
        "That nickname is already taken in this room. Please choose a different name.",
        4009
      );
    }

    const now = Date.now();
    const playerId = crypto.randomUUID();
    const attachment: SocketAttachment = {
      playerId,
      nickname: nicknameResult.data,
      joinedAt: now,
      ...(sessionId ? { sessionId } : {}),
      socketInstanceId: crypto.randomUUID(),
    };

    const currentHumans = this.collectHumanPlayers(meta);
    if (!meta.hostPlayerId || currentHumans.length === 0) {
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

    const existingGame = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
    if (existingGame) {
      this.send(server, {
        type: "game_state",
        game: toPublicGameState(existingGame),
      });
    }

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
    const activeGame =
      meta.status === "in_progress"
        ? ((await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY)) ?? null)
        : null;
    await this.scheduleNextAlarm(meta, activeGame);
  }

  private async removePlayerSocket(
    closingSocket: WebSocket,
    meta: RoomMeta,
    isExplicitLeave = false
  ): Promise<void> {
    const attachment = this.getAttachment(closingSocket);
    if (!attachment) return;

    const now = Date.now();

    // Ignore close events from a stale socket that has already been superseded by a reconnect.
    if (!isExplicitLeave) {
      for (const otherSocket of this.ctx.getWebSockets()) {
        if (otherSocket === closingSocket) continue;
        const otherAtt = this.getAttachment(otherSocket);
        if (
          otherAtt &&
          otherAtt.playerId === attachment.playerId &&
          otherAtt.socketInstanceId !== attachment.socketInstanceId
        ) {
          return;
        }
      }
    }

    // Hold the player's seat & private hand when their connection drops unexpectedly
    // mid-game (e.g. page refresh, mobile backgrounding, brief signal loss), AND
    // briefly hold waiting-lobby seats so switching to WhatsApp to share the link
    // doesn't drop the host or allow a duplicate player with the same nickname.
    if (
      !isExplicitLeave &&
      attachment.sessionId &&
      (meta.status === "in_progress" || meta.status === "waiting")
    ) {
      meta.disconnectedSeats = {
        ...(meta.disconnectedSeats ?? {}),
        [attachment.sessionId]: {
          playerId: attachment.playerId,
          nickname: attachment.nickname,
          joinedAt: attachment.joinedAt,
          disconnectedAt: now,
        },
      };
      meta.lastActivityAt = now;
      meta.expiresAt = now + ROOM_LIFECYCLE.EMPTY_ROOM_TIMEOUT_MS;
      await this.ctx.storage.put(ROOM_META_KEY, meta);
      const heldGame =
        meta.status === "in_progress"
          ? ((await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY)) ?? null)
          : null;
      await this.scheduleNextAlarm(meta, heldGame);
      return;
    }

    const remainingHumans = this.collectHumanPlayers(meta, attachment.playerId);
    const wasHost = meta.hostPlayerId === attachment.playerId;

    if (attachment.sessionId && meta.disconnectedSeats?.[attachment.sessionId]) {
      const nextDisconnected = { ...meta.disconnectedSeats };
      delete nextDisconnected[attachment.sessionId];
      meta.disconnectedSeats = nextDisconnected;
    }

    if (remainingHumans.length === 0) {
      meta.hostPlayerId = null;
      meta.status = "waiting";
      meta.disconnectedSeats = {};
      meta.expiresAt = now + ROOM_LIFECYCLE.EMPTY_ROOM_TIMEOUT_MS;
      await this.ctx.storage.delete(ROOM_GAME_KEY);
    } else if (wasHost) {
      meta.hostPlayerId = remainingHumans[0]!.id;
      meta.expiresAt = now + ROOM_LIFECYCLE.INACTIVITY_TIMEOUT_MS;
    }

    let nextGame: ServerGameState | null = null;
    if (remainingHumans.length > 0 && meta.status === "in_progress") {
      const existingGame = await this.ctx.storage.get<ServerGameState>(ROOM_GAME_KEY);
      if (existingGame && existingGame.phase === "playing") {
        nextGame = removePlayerFromGame(existingGame, attachment.playerId);
        if (!nextGame) {
          meta.status = "waiting";
          meta.disconnectedSeats = {};
          await this.ctx.storage.delete(ROOM_GAME_KEY);
        } else {
          await this.ctx.storage.put(ROOM_GAME_KEY, nextGame);
        }
      }
    }

    meta.lastActivityAt = now;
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

    if (remainingHumans.length > 0) {
      if (nextGame) {
        this.broadcast(
          { type: "game_state", game: toPublicGameState(nextGame) },
          attachment.playerId
        );
        await this.runBotTurnsIfNeeded(meta, nextGame);
      } else if (meta.status === "waiting") {
        this.broadcast(
          { type: "game_state", game: null },
          attachment.playerId
        );
      }
    }
  }

  private collectHumanPlayers(
    meta: RoomMeta,
    excludePlayerId?: string
  ): PlayerSummary[] {
    const players: PlayerSummary[] = [];
    const seenIds = new Set<string>();

    for (const socket of this.ctx.getWebSockets()) {
      const attachment = this.getAttachment(socket);
      if (!attachment) continue;
      if (excludePlayerId && attachment.playerId === excludePlayerId) continue;

      seenIds.add(attachment.playerId);
      players.push({
        id: attachment.playerId,
        nickname: attachment.nickname,
        isHost: attachment.playerId === meta.hostPlayerId,
        joinedAt: attachment.joinedAt,
      });
    }

    // Include temporarily disconnected seats held during an active round or
    // briefly in the waiting lobby (e.g. switching to WhatsApp to share the invite).
    if (meta.disconnectedSeats) {
      const now = Date.now();
      for (const seat of Object.values(meta.disconnectedSeats)) {
        if (meta.status === "waiting" && now - seat.disconnectedAt > WAITING_SEAT_HOLD_MS) {
          continue;
        }
        if (meta.status === "completed") continue;
        if (seenIds.has(seat.playerId)) continue;
        if (excludePlayerId && seat.playerId === excludePlayerId) continue;
        seenIds.add(seat.playerId);
        players.push({
          id: seat.playerId,
          nickname: seat.nickname,
          isHost: seat.playerId === meta.hostPlayerId,
          joinedAt: seat.joinedAt,
        });
      }
    }

    players.sort((a, b) => a.joinedAt - b.joinedAt);
    return players;
  }

  private collectPlayers(
    meta: RoomMeta,
    excludePlayerId?: string
  ): PlayerSummary[] {
    const humans = this.collectHumanPlayers(meta, excludePlayerId);
    const bots: PlayerSummary[] = (meta.bots ?? []).map((bot) => ({
      id: bot.id,
      nickname: bot.nickname,
      isHost: false,
      isBot: true,
      joinedAt: bot.joinedAt,
    }));
    const all = [...humans, ...bots];
    all.sort((a, b) => a.joinedAt - b.joinedAt);
    return all;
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
