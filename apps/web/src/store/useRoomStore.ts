import {
  ServerMessageSchema,
  type GamePublicState,
  type RoomSnapshot,
} from "@tfi-cards/shared-types";
import { create } from "zustand";
import { buildWebSocketUrl } from "../lib/api";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "closed" | "error";

interface RoomEventLog {
  id: string;
  text: string;
  timestamp: number;
}

export interface MoveFeedback {
  code: string;
  message: string;
  cardId: string;
  movieId: string;
  timestamp: number;
}

interface RoomStoreState {
  nickname: string;
  playerId: string | null;
  room: RoomSnapshot | null;
  game: GamePublicState | null;
  hand: string[];
  moveFeedback: MoveFeedback | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
  lastRttMs: number | null;
  events: RoomEventLog[];
  socket: WebSocket | null;
  setNickname: (nickname: string) => void;
  clearError: () => void;
  clearMoveFeedback: () => void;
  connectToRoom: (code: string, nickname: string) => void;
  sendPing: () => void;
  addBot: () => void;
  removeBot: (botId: string) => void;
  startGame: () => void;
  playCard: (cardId: string, movieId: string) => void;
  drawCard: () => void;
  leaveRoom: () => void;
}

function appendEvent(events: RoomEventLog[], text: string, timestamp: number): RoomEventLog[] {
  const next = [
    {
      id: `${timestamp}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      timestamp,
    },
    ...events,
  ];
  return next.slice(0, 14);
}

function sendJson(socket: WebSocket | null, payload: Record<string, unknown>): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(payload));
}

export const useRoomStore = create<RoomStoreState>((set, get) => ({
  nickname: "",
  playerId: null,
  room: null,
  game: null,
  hand: [],
  moveFeedback: null,
  connectionStatus: "idle",
  error: null,
  lastRttMs: null,
  events: [],
  socket: null,

  setNickname: (nickname) => set({ nickname }),
  clearError: () => set({ error: null }),
  clearMoveFeedback: () => set({ moveFeedback: null }),

  connectToRoom: (code, nickname) => {
    const existing = get().socket;
    if (existing) {
      existing.onopen = null;
      existing.onmessage = null;
      existing.onerror = null;
      existing.onclose = null;
      try {
        existing.close(1000, "Switching connection");
      } catch {
        // Ignore already-closed sockets.
      }
    }

    const wsUrl = buildWebSocketUrl(`/ws/rooms/${encodeURIComponent(code)}`, {
      nickname: nickname.trim(),
    });

    set({
      nickname: nickname.trim(),
      playerId: null,
      room: null,
      game: null,
      hand: [],
      moveFeedback: null,
      connectionStatus: "connecting",
      error: null,
      lastRttMs: null,
      events: [],
      socket: null,
    });

    const socket = new WebSocket(wsUrl);
    let receivedServerError = false;

    socket.onopen = () => {
      if (get().socket !== socket) return;
      set({ connectionStatus: "connecting" });
    };

    socket.onmessage = (event) => {
      if (get().socket !== socket) return;
      if (typeof event.data !== "string") return;

      let raw: unknown;
      try {
        raw = JSON.parse(event.data);
      } catch {
        set({ error: "Received invalid JSON from server." });
        return;
      }

      const parsed = ServerMessageSchema.safeParse(raw);
      if (!parsed.success) {
        set({ error: "Received unrecognized message from server." });
        return;
      }

      const message = parsed.data;
      switch (message.type) {
        case "welcome": {
          set((state) => ({
            playerId: message.playerId,
            room: message.room,
            connectionStatus: "connected",
            error: null,
            events: appendEvent(
              state.events,
              `Connected to room ${message.room.code} as ${nickname.trim()}.`,
              Date.now()
            ),
          }));
          break;
        }
        case "room_state": {
          set({ room: message.room });
          break;
        }
        case "game_state": {
          set((state) => ({
            game: message.game,
            error: null,
            moveFeedback:
              message.game?.lastMove &&
              message.game.lastMove.playerId === state.playerId &&
              message.game.lastMove.action === "play"
                ? null
                : state.moveFeedback,
            hand: message.game === null ? [] : state.hand,
          }));
          break;
        }
        case "hand_state": {
          set({ hand: message.hand });
          break;
        }
        case "move_rejected": {
          set({
            moveFeedback: {
              code: message.code,
              message: message.message,
              cardId: message.cardId,
              movieId: message.movieId,
              timestamp: Date.now(),
            },
          });
          break;
        }
        case "player_event": {
          const verb = message.event === "joined" ? "joined" : "left";
          set((state) => ({
            events: appendEvent(
              state.events,
              `${message.player.nickname} ${verb} the room.`,
              message.timestamp
            ),
          }));
          break;
        }
        case "pong": {
          const rtt = Math.max(0, Math.round(Date.now() - message.clientTime));
          set((state) => ({
            lastRttMs: rtt,
            events: appendEvent(
              state.events,
              `Server pong (${rtt} ms).`,
              message.serverTime
            ),
          }));
          break;
        }
        case "error": {
          // Gameplay-level rejections should not lock the user into an error screen
          // if the socket stays open and connected.
          const isFatalSocketError =
            stateIsConnecting(get().connectionStatus) ||
            message.code === "ROOM_EXPIRED" ||
            message.code === "ROOM_NOT_FOUND" ||
            message.code === "ROOM_FULL" ||
            message.code === "NICKNAME_TAKEN" ||
            message.code === "GAME_IN_PROGRESS";

          if (isFatalSocketError) {
            receivedServerError = true;
            set({
              error: message.message,
              connectionStatus: "error",
            });
          } else {
            set({ error: message.message });
          }
          break;
        }
      }
    };

    socket.onerror = () => {
      if (get().socket !== socket) return;
      if (!receivedServerError) {
        set({
          connectionStatus: "error",
          error: "Could not establish WebSocket connection to the game server.",
        });
      }
    };

    socket.onclose = (event) => {
      if (get().socket !== socket) return;
      set((state) => ({
        socket: null,
        connectionStatus:
          receivedServerError || state.connectionStatus === "error"
            ? "error"
            : "closed",
        error:
          state.error ??
          (event.code !== 1000 && event.reason ? event.reason : null),
      }));
    };

    set({ socket });
  },

  sendPing: () => sendJson(get().socket, { type: "ping", clientTime: Date.now() }),
  addBot: () => sendJson(get().socket, { type: "add_bot" }),
  removeBot: (botId) => sendJson(get().socket, { type: "remove_bot", botId }),
  startGame: () => sendJson(get().socket, { type: "start_game" }),
  playCard: (cardId, movieId) => {
    set({ moveFeedback: null, error: null });
    sendJson(get().socket, { type: "play_card", cardId, movieId });
  },
  drawCard: () => {
    set({ moveFeedback: null, error: null });
    sendJson(get().socket, { type: "draw_card" });
  },

  leaveRoom: () => {
    const socket = get().socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ type: "leave" }));
        socket.close(1000, "Left room");
      } catch {
        // Ignore close errors.
      }
    } else if (socket) {
      try {
        socket.close(1000, "Left room");
      } catch {
        // Ignore close errors.
      }
    }

    set({
      socket: null,
      playerId: null,
      room: null,
      game: null,
      hand: [],
      moveFeedback: null,
      connectionStatus: "idle",
      error: null,
      lastRttMs: null,
      events: [],
    });
  },
}));

function stateIsConnecting(status: ConnectionStatus): boolean {
  return status === "connecting" || status === "idle";
}
