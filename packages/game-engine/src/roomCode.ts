import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomCodeSchema,
  type RoomCode,
} from "@tfi-cards/shared-types";

export const DEFAULT_MAX_PLAYERS = 6;
export const MIN_PLAYERS_TO_START = 2;

export const ROOM_LIFECYCLE = {
  /** Time before an empty newly created or vacated room is deleted. */
  EMPTY_ROOM_TIMEOUT_MS: 10 * 60 * 1000,
  /** Time before an inactive room with no messages/events is deleted. */
  INACTIVITY_TIMEOUT_MS: 30 * 60 * 1000,
  /** Grace window before a completed room's state is purged. */
  COMPLETED_GAME_CLEANUP_MS: 5 * 60 * 1000,
} as const;

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function parseRoomCode(raw: string): RoomCode | null {
  const result = RoomCodeSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/**
 * Generates a random room code using the Web Standard Crypto API.
 * Safe for both Cloudflare Workers and browser runtimes.
 */
export function generateRoomCode(
  randomBytes: (size: number) => Uint8Array = (size) => {
    const buffer = new Uint8Array(size);
    crypto.getRandomValues(buffer);
    return buffer;
  }
): RoomCode {
  const alphabetLength = ROOM_CODE_ALPHABET.length;
  const maxValidByte = 256 - (256 % alphabetLength);
  let code = "";

  while (code.length < ROOM_CODE_LENGTH) {
    const bytes = randomBytes(ROOM_CODE_LENGTH);
    for (const byte of bytes) {
      if (byte >= maxValidByte) {
        continue;
      }
      code += ROOM_CODE_ALPHABET[byte % alphabetLength];
      if (code.length === ROOM_CODE_LENGTH) {
        break;
      }
    }
  }

  return code;
}
