import { z } from "zod";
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
