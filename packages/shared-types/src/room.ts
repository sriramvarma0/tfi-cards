import { z } from "zod";

/**
 * Room code alphabet excludes visually ambiguous characters (0, O, 1, I).
 */
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const RoomCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) =>
      value.length === ROOM_CODE_LENGTH &&
      /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/.test(value),
    {
      message: `Room code must be ${ROOM_CODE_LENGTH} characters (letters/digits excluding 0, O, 1, I).`,
    }
  );

export type RoomCode = z.infer<typeof RoomCodeSchema>;

export const NicknameSchema = z
  .string()
  .trim()
  .min(2, "Nickname must be at least 2 characters.")
  .max(20, "Nickname must be at most 20 characters.")
  .refine((value) => !/[\r\n\t]/.test(value), {
    message: "Nickname cannot contain control whitespace.",
  });

export type Nickname = z.infer<typeof NicknameSchema>;

export const RoomStatusSchema = z.enum([
  "waiting",
  "in_progress",
  "completed",
]);

export type RoomStatus = z.infer<typeof RoomStatusSchema>;

export const PlayerSummarySchema = z.object({
  id: z.string().min(1),
  nickname: NicknameSchema,
  isHost: z.boolean(),
  isBot: z.boolean().optional(),
  joinedAt: z.number().int().nonnegative(),
});

export type PlayerSummary = z.infer<typeof PlayerSummarySchema>;

export const RoomSnapshotSchema = z.object({
  code: RoomCodeSchema,
  status: RoomStatusSchema,
  maxPlayers: z.number().int().positive(),
  hostPlayerId: z.string().nullable(),
  players: z.array(PlayerSummarySchema),
  createdAt: z.number().int().nonnegative(),
  lastActivityAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});

export type RoomSnapshot = z.infer<typeof RoomSnapshotSchema>;

export const CreateRoomRequestSchema = z
  .object({
    maxPlayers: z.number().int().min(2).max(6).optional(),
  })
  .strict()
  .optional();

export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

export const CreateRoomResponseSchema = z.object({
  code: RoomCodeSchema,
  status: RoomStatusSchema,
  maxPlayers: z.number().int().positive(),
  createdAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});

export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;

export const RoomInfoResponseSchema = z.object({
  code: RoomCodeSchema,
  status: RoomStatusSchema,
  playerCount: z.number().int().nonnegative(),
  maxPlayers: z.number().int().positive(),
  createdAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});

export type RoomInfoResponse = z.infer<typeof RoomInfoResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  environment: z.string(),
  version: z.string(),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.string(),
  code: z.string(),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
