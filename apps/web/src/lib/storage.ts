const NICKNAME_KEY = "tfi-cards:nickname";
const HAND_VIEW_KEY = "tfi-cards:hand-view";
const LAST_ROOM_KEY = "tfi-cards:last-room";
const SEAT_PREFIX = "tfi-cards:seat:";
const LAST_ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export type HandViewMode = "fan" | "grid";

export interface SavedRoomSession {
  code: string;
  nickname: string;
  sessionId: string;
  updatedAt: number;
}

function safeGet(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage may be unavailable in private browsing or restricted sandboxes.
  }
}

function safeRemove(storage: Storage | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

function getLocal(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

function getSession(): Storage | null {
  return typeof window === "undefined" ? null : window.sessionStorage;
}

function makeSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `s_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function loadSavedNickname(): string {
  return safeGet(getLocal(), NICKNAME_KEY) ?? "";
}

export function saveNickname(nickname: string): void {
  const trimmed = nickname.trim();
  if (trimmed) {
    safeSet(getLocal(), NICKNAME_KEY, trimmed);
  } else {
    safeRemove(getLocal(), NICKNAME_KEY);
  }
}

export function loadSavedHandView(): HandViewMode {
  return safeGet(getLocal(), HAND_VIEW_KEY) === "grid" ? "grid" : "fan";
}

export function saveHandView(view: HandViewMode): void {
  safeSet(getLocal(), HAND_VIEW_KEY, view);
}

export function loadLastRoom(): SavedRoomSession | null {
  const raw = safeGet(getLocal(), LAST_ROOM_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedRoomSession>;
    if (
      typeof parsed.code !== "string" ||
      typeof parsed.nickname !== "string" ||
      typeof parsed.sessionId !== "string" ||
      typeof parsed.updatedAt !== "number"
    ) {
      safeRemove(getLocal(), LAST_ROOM_KEY);
      return null;
    }
    if (Date.now() - parsed.updatedAt > LAST_ROOM_TTL_MS) {
      safeRemove(getLocal(), LAST_ROOM_KEY);
      return null;
    }
    return parsed as SavedRoomSession;
  } catch {
    safeRemove(getLocal(), LAST_ROOM_KEY);
    return null;
  }
}

export function saveLastRoom(code: string, nickname: string, sessionId: string): void {
  const payload: SavedRoomSession = {
    code: code.toUpperCase(),
    nickname: nickname.trim(),
    sessionId,
    updatedAt: Date.now(),
  };
  safeSet(getLocal(), LAST_ROOM_KEY, JSON.stringify(payload));
}

export function clearLastRoom(): void {
  safeRemove(getLocal(), LAST_ROOM_KEY);
}

/**
 * Returns a persistent anonymous seat token for a room+nickname pair.
 * Checks `sessionStorage` first so two separate tabs in the same browser can
 * join as different players without colliding, then falls back to `localStorage`
 * so closing and reopening a mobile browser tab can still reclaim the exact seat.
 */
export function getOrCreateSeatSessionId(code: string, nickname: string): string {
  const normalizedCode = code.toUpperCase();
  const normalizedNick = nickname.trim().toLowerCase();
  const sessionKey = `${SEAT_PREFIX}${normalizedCode}`;

  const existingTab = safeGet(getSession(), sessionKey);
  if (existingTab) {
    try {
      const parsed = JSON.parse(existingTab) as { sessionId?: string; nickname?: string };
      if (parsed.sessionId && parsed.nickname?.toLowerCase() === normalizedNick) {
        return parsed.sessionId;
      }
    } catch {
      // Ignore malformed entry and regenerate.
    }
  }

  const last = loadLastRoom();
  if (
    last &&
    last.code === normalizedCode &&
    last.nickname.toLowerCase() === normalizedNick
  ) {
    safeSet(
      getSession(),
      sessionKey,
      JSON.stringify({ sessionId: last.sessionId, nickname: nickname.trim() })
    );
    return last.sessionId;
  }

  const fresh = makeSessionId();
  safeSet(
    getSession(),
    sessionKey,
    JSON.stringify({ sessionId: fresh, nickname: nickname.trim() })
  );
  return fresh;
}

export function clearSeatSessionId(code: string): void {
  safeRemove(getSession(), `${SEAT_PREFIX}${code.toUpperCase()}`);
}
