import { describe, expect, it } from "vitest";
import { ClientMessageSchema, NicknameSchema, RoomCodeSchema } from "./index";

describe("shared-types schemas", () => {
  it("normalizes and accepts valid room codes", () => {
    expect(RoomCodeSchema.parse(" ab23cd ")).toBe("AB23CD");
  });

  it("rejects ambiguous characters and invalid lengths in room codes", () => {
    expect(RoomCodeSchema.safeParse("AB01CD").success).toBe(false);
    expect(RoomCodeSchema.safeParse("ABOI23").success).toBe(false);
    expect(RoomCodeSchema.safeParse("ABC").success).toBe(false);
    expect(RoomCodeSchema.safeParse("ABCDEFG").success).toBe(false);
  });

  it("validates temporary nicknames", () => {
    expect(NicknameSchema.parse("  NTRFan  ")).toBe("NTRFan");
    expect(NicknameSchema.safeParse("A").success).toBe(false);
    expect(NicknameSchema.safeParse("A".repeat(21)).success).toBe(false);
    expect(NicknameSchema.safeParse("Bad\nName").success).toBe(false);
  });

  it("accepts only strictly allowed client messages", () => {
    expect(
      ClientMessageSchema.safeParse({ type: "ping", clientTime: 1234 }).success
    ).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "leave" }).success).toBe(true);

    // Reject untrusted extra fields or fabricated authoritative actions.
    expect(
      ClientMessageSchema.safeParse({
        type: "ping",
        clientTime: 1234,
        isHost: true,
      }).success
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "claim_win",
        winnerId: "player-1",
      }).success
    ).toBe(false);
  });
});
