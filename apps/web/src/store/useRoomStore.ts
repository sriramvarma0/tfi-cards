import {
  ServerMessageSchema,
  type GamePublicState,
  type RoomSnapshot,
} from "@tfi-cards/shared-types";
import { create } from "zustand";
import { buildWebSocketUrl } from "../lib/api";
import {
  clearLastRoom,
  clearSeatSessionId,
  getOrCreateSeatSessionId,
  loadSavedNickname,
  saveLastRoom,
  saveNickname,
} from "../lib/storage";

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

export interface PendingMove {
  cardId: string;
  movieId: string;
  startedAt: number;
}

interface RoomStoreState {
  nickname: string;
  activeRoomCode: string | null;
  playerId: string | null;
  room: RoomSnapshot | null;
  game: GamePublicState | null;
  hand: string[];
  moveFeedback: MoveFeedback | null;
  pendingMove: PendingMove | null;
  connectionStatus: ConnectionStatus;
  reconnecting: boolean;
  error: string | null;
  errorCode: string | null;
  lastRttMs: number | null;
  events: RoomEventLog[];
  socket: WebSocket | null;
  setNickname: (nickname: string) => void;
  clearError: () => void;
  clearMoveFeedback: () => void;
  connectToRoom: (code: string, nickname: string) => void;
  reconnectNow: () => void;
  sendPing: () => void;
  addBot: () => void;
  removeBot: (botId: string) => void;
  startGame: () => void;
  playCard: (cardId: string, movieId: string) => void;
  drawCard: () => void;
  disconnectSocket: () => void;
  leaveRoom: () => void;
}

const MAX_RECONNECT_DELAY_MS = 6000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const PENDING_MOVE_TIMEOUT_MS = 5000;

let manualDisconnect = false;
let fatalConnectionError = false;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let pendingMoveTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function clearHeartbeatTimer(): void {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function clearPendingMoveTimer(): void {
  if (pendingMoveTimer !== null) {
    clearTimeout(pendingMoveTimer);
    pendingMoveTimer = null;
  }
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

function detachAndClose(socket: WebSocket | null, code = 1000, reason = "Closing"): void {
  if (!socket) return;
  socket.onopen = null;
  socket.onmessage = null;
  socket.onerror = null;
  socket.onclose = null;
  try {
    socket.close(code, reason);
  } catch {
    // Ignore already-closed sockets.
  }
}

function stateIsConnecting(status: ConnectionStatus): boolean {
  return status === "connecting" || status === "idle";
}

function isFatalErrorCode(code: string): boolean {
  return (
    code === "ROOM_EXPIRED" ||
    code === "ROOM_NOT_FOUND" ||
    code === "ROOM_FULL" ||
    code === "NICKNAME_TAKEN" ||
    code === "GAME_IN_PROGRESS" ||
    code === "INVALID_NICKNAME"
  );
}

export const useRoomStore = create<RoomStoreState>((set, get) => {
  const ensureBrowserListeners = () => {
    if (listenersBound || typeof window === "undefined") return;
    listenersBound = true;

    const tryWakeReconnect = () => {
      const state = get();
      if (manualDisconnect || fatalConnectionError) return;
      if (!state.activeRoomCode || !state.nickname) return;
      const ws = state.socket;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        clearReconnectTimer();
        reconnectAttempt = 0;
        openSocket(state.activeRoomCode, state.nickname, true);
      } else if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "ping", clientTime: Date.now() }));
        } catch {
          clearReconnectTimer();
          reconnectAttempt = 0;
          openSocket(state.activeRoomCode, state.nickname, true);
        }
      }
    };

    window.addEventListener("online", tryWakeReconnect);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        tryWakeReconnect();
      }
    });
  };

  const scheduleReconnect = (code: string, nickname: string) => {
    if (manualDisconnect || fatalConnectionError) return;
    clearReconnectTimer();
    const delay = Math.min(MAX_RECONNECT_DELAY_MS, 900 * 2 ** reconnectAttempt);
    reconnectAttempt += 1;
    set({ reconnecting: true });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      const state = get();
      if (manualDisconnect || fatalConnectionError) return;
      if (state.activeRoomCode !== code) return;
      openSocket(code, nickname, true);
    }, delay);
  };

  const startHeartbeat = (socket: WebSocket) => {
    clearHeartbeatTimer();
    heartbeatTimer = setInterval(() => {
      if (get().socket !== socket) {
        clearHeartbeatTimer();
        return;
      }
      if (socket.readyState !== WebSocket.OPEN) return;
      try {
        socket.send(JSON.stringify({ type: "ping", clientTime: Date.now() }));
      } catch {
        // Let onclose/reconnect handle dead sockets.
      }
    }, HEARTBEAT_INTERVAL_MS);
  };

  const openSocket = (code: string, nickname: string, isReconnect: boolean) => {
    const trimmed = nickname.trim();
    saveNickname(trimmed);
    clearReconnectTimer();
    clearHeartbeatTimer();
    detachAndClose(get().socket, 1000, "Switching connection");

    const sessionId = getOrCreateSeatSessionId(code, trimmed);
    saveLastRoom(code, trimmed, sessionId);
    const wsUrl = buildWebSocketUrl(`/ws/rooms/${encodeURIComponent(code)}`, {
      nickname: trimmed,
      sessionId,
    });

    if (isReconnect) {
      // Preserve visible board/hand during seamless reconnect so the UI doesn't flash blank.
      set({
        activeRoomCode: code,
        nickname: trimmed,
        connectionStatus: "connecting",
        reconnecting: true,
        pendingMove: null,
      });
    } else {
      set({
        activeRoomCode: code,
        nickname: trimmed,
        playerId: null,
        room: null,
        game: null,
        hand: [],
        moveFeedback: null,
        pendingMove: null,
        connectionStatus: "connecting",
        reconnecting: false,
        error: null,
        errorCode: null,
        lastRttMs: null,
        events: [],
        socket: null,
      });
    }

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
          reconnectAttempt = 0;
          clearReconnectTimer();
          startHeartbeat(socket);
          saveLastRoom(message.room.code, trimmed, sessionId);
          set((state) => ({
            playerId: message.playerId,
            room: message.room,
            connectionStatus: "connected",
            reconnecting: false,
            error: null,
            errorCode: null,
            events: appendEvent(
              state.events,
              isReconnect
                ? `Reconnected to room ${message.room.code}.`
                : `Connected to room ${message.room.code} as ${trimmed}.`,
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
          clearPendingMoveTimer();
          set((state) => ({
            game: message.game,
            pendingMove: null,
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
          clearPendingMoveTimer();
          set({
            pendingMove: null,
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
          set({ lastRttMs: rtt });
          break;
        }
        case "error": {
          clearPendingMoveTimer();
          if (message.code === "ROOM_EXPIRED" || message.code === "ROOM_NOT_FOUND") {
            clearLastRoom();
            clearSeatSessionId(code);
          }

          const isFatalSocketError =
            stateIsConnecting(get().connectionStatus) || isFatalErrorCode(message.code);

          if (isFatalSocketError) {
            receivedServerError = true;
            fatalConnectionError = true;
            clearReconnectTimer();
            clearHeartbeatTimer();
            set({
              error: message.message,
              errorCode: message.code,
              pendingMove: null,
              connectionStatus: "error",
              reconnecting: false,
            });
          } else {
            set({ error: message.message, errorCode: message.code, pendingMove: null });
          }
          break;
        }
      }
    };

    socket.onerror = () => {
      if (get().socket !== socket) return;
      if (!receivedServerError && !manualDisconnect) {
        set({
          connectionStatus: "error",
          error: isReconnect
            ? "Connection dropped. Retrying automatically..."
            : "Could not establish WebSocket connection to the game server.",
        });
      }
    };

    socket.onclose = (event) => {
      if (get().socket !== socket) return;
      clearHeartbeatTimer();
      clearPendingMoveTimer();

      const replacedByOtherTab = event.reason === "Replaced by reconnect";
      const shouldRetry =
        !manualDisconnect &&
        !fatalConnectionError &&
        !receivedServerError &&
        !replacedByOtherTab;
      set((state) => ({
        socket: null,
        pendingMove: null,
        reconnecting: shouldRetry,
        connectionStatus:
          receivedServerError || state.connectionStatus === "error"
            ? "error"
            : "closed",
        error: replacedByOtherTab
          ? "You opened this room in another tab or window."
          : state.error ??
            (event.code !== 1000 && event.reason
              ? event.reason
              : shouldRetry
                ? "Connection lost. Reconnecting automatically..."
                : null),
      }));

      if (shouldRetry) {
        scheduleReconnect(code, trimmed);
      }
    };

    set({ socket });
  };

  const sendOrReconnect = (payload: Record<string, unknown>, actionLabel: string): boolean => {
    const state = get();
    const socket = state.socket;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify(payload));
        return true;
      } catch {
        // Fall through to reconnect path below.
      }
    }

    if (state.activeRoomCode && state.nickname && !manualDisconnect && !fatalConnectionError) {
      set({
        error: `Reconnecting to server — please tap ${actionLabel} again once connected.`,
      });
      clearReconnectTimer();
      reconnectAttempt = 0;
      openSocket(state.activeRoomCode, state.nickname, true);
    } else {
      set({ error: "Not connected to the game server. Please reconnect or refresh." });
    }
    return false;
  };

  return {
    nickname: loadSavedNickname(),
    activeRoomCode: null,
    playerId: null,
    room: null,
    game: null,
    hand: [],
    moveFeedback: null,
    pendingMove: null,
    connectionStatus: "idle",
    reconnecting: false,
    error: null,
    errorCode: null,
    lastRttMs: null,
    events: [],
    socket: null,

    setNickname: (nickname) => {
      saveNickname(nickname);
      set({ nickname });
    },
    clearError: () => set({ error: null, errorCode: null }),
    clearMoveFeedback: () => set({ moveFeedback: null }),

    connectToRoom: (code, nickname) => {
      ensureBrowserListeners();
      manualDisconnect = false;
      fatalConnectionError = false;
      reconnectAttempt = 0;
      openSocket(code, nickname, false);
    },

    reconnectNow: () => {
      const state = get();
      if (!state.activeRoomCode || !state.nickname) return;
      manualDisconnect = false;
      fatalConnectionError = false;
      reconnectAttempt = 0;
      clearReconnectTimer();
      openSocket(state.activeRoomCode, state.nickname, true);
    },

    sendPing: () => {
      sendOrReconnect({ type: "ping", clientTime: Date.now() }, "Ping");
    },
    addBot: () => {
      sendOrReconnect({ type: "add_bot" }, "Add Bot");
    },
    removeBot: (botId) => {
      sendOrReconnect({ type: "remove_bot", botId }, "Remove Bot");
    },
    startGame: () => {
      sendOrReconnect({ type: "start_game" }, "Start Game");
    },
    playCard: (cardId, movieId) => {
      clearPendingMoveTimer();
      const sent = sendOrReconnect({ type: "play_card", cardId, movieId }, "Play");
      if (!sent) {
        set({ pendingMove: null });
        return;
      }
      set({
        pendingMove: { cardId, movieId, startedAt: Date.now() },
        error: null,
      });
      pendingMoveTimer = setTimeout(() => {
        pendingMoveTimer = null;
        if (get().pendingMove?.cardId === cardId && get().pendingMove?.movieId === movieId) {
          set({
            pendingMove: null,
            moveFeedback: {
              code: "TIMEOUT",
              message: "Server didn't respond in time. Please check your connection and tap again.",
              cardId,
              movieId,
              timestamp: Date.now(),
            },
          });
        }
      }, PENDING_MOVE_TIMEOUT_MS);
    },
    drawCard: () => {
      clearPendingMoveTimer();
      set({ moveFeedback: null, error: null, pendingMove: null });
      sendOrReconnect({ type: "draw_card" }, "Draw Card");
    },

    // Disconnects without sending `leave` so the server holds the player's seat on refresh/unmount.
    disconnectSocket: () => {
      manualDisconnect = true;
      fatalConnectionError = false;
      reconnectAttempt = 0;
      clearReconnectTimer();
      clearHeartbeatTimer();
      clearPendingMoveTimer();
      detachAndClose(get().socket, 1000, "Disconnected");
      set({
        socket: null,
        activeRoomCode: null,
        playerId: null,
        room: null,
        game: null,
        hand: [],
        moveFeedback: null,
        pendingMove: null,
        connectionStatus: "idle",
        reconnecting: false,
        error: null,
        errorCode: null,
        lastRttMs: null,
        events: [],
      });
    },

    // Explicit user-initiated exit — frees the seat immediately and forgets the saved room.
    leaveRoom: () => {
      manualDisconnect = true;
      fatalConnectionError = false;
      reconnectAttempt = 0;
      clearReconnectTimer();
      clearHeartbeatTimer();
      clearPendingMoveTimer();
      const activeCode = get().room?.code ?? get().activeRoomCode;
      const socket = get().socket;
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: "leave" }));
        } catch {
          // Ignore send errors.
        }
      }
      detachAndClose(socket, 1000, "Left room");
      clearLastRoom();
      if (activeCode) {
        clearSeatSessionId(activeCode);
      }

      set({
        socket: null,
        activeRoomCode: null,
        playerId: null,
        room: null,
        game: null,
        hand: [],
        moveFeedback: null,
        pendingMove: null,
        connectionStatus: "idle",
        reconnecting: false,
        error: null,
        errorCode: null,
        lastRttMs: null,
        events: [],
      });
    },
  };
});
