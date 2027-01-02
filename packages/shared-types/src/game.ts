import { z } from "zod";

export const DEFAULT_STARTING_HAND_SIZE = 7;

export const GamePhaseSchema = z.enum(["playing", "completed"]);

export type GamePhase = z.infer<typeof GamePhaseSchema>;

export const GameMoveActionSchema = z.enum(["play", "draw", "pass"]);

export type GameMoveAction = z.infer<typeof GameMoveActionSchema>;

export const GameMoveSchema = z
  .object({
    moveNumber: z.number().int().positive(),
    playerId: z.string().min(1),
    playerNickname: z.string().min(1),
    action: GameMoveActionSchema,
    fromCardId: z.string().min(1).nullable(),
    toCardId: z.string().min(1).nullable(),
    movieId: z.string().min(1).nullable(),
    movieTitle: z.string().min(1).nullable(),
    movieYear: z.number().int().nullable(),
    wrongGuess: z.boolean().optional(),
    timestamp: z.number().int().nonnegative(),
  })
  .strict();

export type GameMove = z.infer<typeof GameMoveSchema>;

/**
 * Authoritative public view of an active or completed game.
 * Private player hands are NEVER included in this payload.
 */
export const GamePublicStateSchema = z
  .object({
    phase: GamePhaseSchema,
    roundNumber: z.number().int().positive(),
    activeCardId: z.string().min(1),
    drawPileCount: z.number().int().nonnegative(),
    discardPileCount: z.number().int().nonnegative(),
    turnPlayerId: z.string().nullable(),
    turnExpiresAt: z.number().int().nonnegative().nullable().optional(),
    turnOrder: z.array(z.string().min(1)),
    handCounts: z.record(z.string(), z.number().int().nonnegative()),
    lastMove: GameMoveSchema.nullable(),
    recentMoves: z.array(GameMoveSchema),
    winnerId: z.string().nullable(),
    winnerNickname: z.string().nullable(),
    totalMoves: z.number().int().nonnegative(),
    startedAt: z.number().int().nonnegative(),
    endedAt: z.number().int().nonnegative().nullable(),
  })
  .strict();

export type GamePublicState = z.infer<typeof GamePublicStateSchema>;
