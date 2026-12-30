import { z } from "zod";
import { GamePublicStateSchema } from "./game";
import { PlayerSummarySchema, RoomSnapshotSchema } from "./room";

/**
 * Messages accepted from WebSocket clients.
 * Strictly validated on the server; clients may never submit authoritative
 * state, player IDs, host flags, or resolved challenge outcomes.
 */
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("ping"),
      clientTime: z.number().finite().nonnegative(),
    })
    .strict(),
  z
    .object({
      type: z.literal("leave"),
    })
    .strict(),
  z
    .object({
      type: z.literal("start_game"),
    })
    .strict(),
  z
    .object({
      type: z.literal("add_bot"),
    })
    .strict(),
  z
    .object({
      type: z.literal("remove_bot"),
      botId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("play_card"),
      cardId: z.string().min(1),
      movieId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("draw_card"),
    })
    .strict(),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

/**
 * Authoritative messages broadcast by the GameRoom Durable Object.
 */
export const ServerMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("welcome"),
      playerId: z.string().min(1),
      room: RoomSnapshotSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("room_state"),
      room: RoomSnapshotSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("game_state"),
      game: GamePublicStateSchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("hand_state"),
      hand: z.array(z.string().min(1)),
    })
    .strict(),
  z
    .object({
      type: z.literal("move_rejected"),
      cardId: z.string().min(1),
      movieId: z.string().min(1),
      code: z.string().min(1),
      message: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("player_event"),
      event: z.enum(["joined", "left"]),
      player: PlayerSummarySchema,
      timestamp: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      type: z.literal("pong"),
      clientTime: z.number().finite().nonnegative(),
      serverTime: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      type: z.literal("error"),
      code: z.string(),
      message: z.string(),
    })
    .strict(),
]);

export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/**
 * Messages for the stateless /ws/echo connectivity test endpoint.
 */
export const EchoPingSchema = z
  .object({
    type: z.literal("ping"),
    clientTime: z.number().finite().nonnegative(),
  })
  .strict();

export const EchoPongSchema = z
  .object({
    type: z.literal("pong"),
    clientTime: z.number().finite().nonnegative(),
    serverTime: z.number().int().nonnegative(),
  })
  .strict();

export type EchoPing = z.infer<typeof EchoPingSchema>;
export type EchoPong = z.infer<typeof EchoPongSchema>;
