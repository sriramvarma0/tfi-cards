import {
  ServerMessageSchema,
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

interface RoomStoreState {
  nickname: string;
  playerId: string | null;
  room: RoomSnapshot | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
  lastRttMs: number | null;
  events: RoomEventLog[];
  socket: WebSocket | null;
  setNickname: (nickname: string) => void;
  clearError: () => void;
  connectToRoom: (code: string, nickname: string) => void;
  sendPing: () => void;
  leaveRoom: () => void;
}

function appendEvent(events: RoomEventLog[], text: string, timestamp: number): RoomEventLog[] {
  const next = [{ id: `${timestamp}-${Math.random().toString(36).slice(2, 7)}`, text, timestamp }, ...events];
  return next.slice(0, 12);
}

export const useRoomStore = create<RoomStoreState>((set, get) => ({
  nickname: "",
  playerId: null,
  room: null,
  connectionStatus: "idle",
  error: null,
  lastRttMs: null,
  events: [],
  socket: null,

  setNickname: (nickname) => set({ nickname }),
  clearError: () => set({ error: null }),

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
            events: appendEvent(state.events, `Server pong (${rtt} ms).`, message.serverTime),
          }));
          break;
        }
        case "error": {
          receivedServerError = true;
          set({
            error: message.message,
            connectionStatus: "error",
          });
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
        connectionStatus: receivedServerError || state.connectionStatus === "error" ? "error" : "closed",
        error:
          state.error ??
          (event.code !== 1000 && event.reason ? event.reason : null),
      }));
    };

    set({ socket });
  },

  sendPing: () => {
    const socket = get().socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(
      JSON.stringify({
        type: "ping",
        clientTime: Date.now(),
      })
    );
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
      connectionStatus: "idle",
      error: null,
      lastRttMs: null,
      events: [],
    });
  },
}));
