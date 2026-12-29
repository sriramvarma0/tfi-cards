import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "@tfi-cards/shared-types";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_PLAYERS,
  generateRoomCode,
  normalizeRoomCode,
  parseRoomCode,
} from "./roomCode";

describe("game-engine roomCode helpers", () => {
  it("normalizes and parses room codes", () => {
    expect(normalizeRoomCode("  k9m2p3  ")).toBe("K9M2P3");
    expect(parseRoomCode("k9m2p3")).toBe("K9M2P3");
    expect(parseRoomCode("000000")).toBeNull();
  });

  it("generates valid room codes using only allowed characters", () => {
    const code = generateRoomCode();
    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    for (const char of code) {
      expect(ROOM_CODE_ALPHABET).toContain(char);
    }
  });

  it("supports deterministic byte generators without modulo bias bytes", () => {
    // Bytes >= 256 - (256 % 32) don't exist here since 256 % 32 === 0,
    // so byte 0 maps to 'A', byte 1 maps to 'B', etc.
    const code = generateRoomCode(() => new Uint8Array([0, 1, 2, 3, 4, 5]));
    expect(code).toBe(ROOM_CODE_ALPHABET.slice(0, ROOM_CODE_LENGTH));
  });

  it("exposes expected default room capacity", () => {
    expect(DEFAULT_MAX_PLAYERS).toBe(6);
  });
});
