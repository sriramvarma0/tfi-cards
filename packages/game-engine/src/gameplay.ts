import {
  DEFAULT_STARTING_HAND_SIZE,
  type GameMove,
  type GamePublicState,
  type Movie,
  type RelationshipIndex,
} from "@tfi-cards/shared-types";
import { getLegalMoves, getSharedMovies, validateConnectionMove } from "./connections";

const MAX_RECENT_MOVES = 16;

export const TURN_DURATION_MS = 50_000;

export type RandomIntFn = (maxExclusive: number) => number;

export function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxValid = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value < maxValid) {
      return value % maxExclusive;
    }
  }
}

export function shuffleDeck<T>(
  items: readonly T[],
  randomInt: RandomIntFn = cryptoRandomInt
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Private authoritative game state stored in Durable Object SQLite storage.
 * Never send this object directly to clients; always project via `toPublicGameState`.
 */
export interface ServerGameState {
  phase: "playing" | "completed";
  roundNumber: number;
  activeCardId: string;
  drawPile: string[];
  discardPile: string[];
  turnOrder: string[];
  turnIndex: number;
  turnExpiresAt?: number | null;
  hands: Record<string, string[]>;
  playerNames: Record<string, string>;
  lastMove: GameMove | null;
  recentMoves: GameMove[];
  winnerId: string | null;
  winnerNickname: string | null;
  totalMoves: number;
  startedAt: number;
  endedAt: number | null;
}

export interface CreateGameParams {
  players: readonly { id: string; nickname: string }[];
  deckCardIds: readonly string[];
  roundNumber?: number;
  handSize?: number;
  now?: number;
  randomInt?: RandomIntFn;
}

export type MoveResult =
  | { ok: true; state: ServerGameState; move: GameMove }
  | { ok: false; code: string; message: string };

export function createNewGame(params: CreateGameParams): ServerGameState {
  const {
    players,
    deckCardIds,
    roundNumber = 1,
    handSize = DEFAULT_STARTING_HAND_SIZE,
    now = Date.now(),
    randomInt = cryptoRandomInt,
  } = params;

  if (players.length < 2) {
    throw new Error("At least 2 players are required to start a game.");
  }

  const maxAffordableHand = Math.floor((deckCardIds.length - 1) / players.length);
  const effectiveHandSize = Math.max(1, Math.min(handSize, maxAffordableHand));
  const shuffled = shuffleDeck(deckCardIds, randomInt);

  const hands: Record<string, string[]> = {};
  const playerNames: Record<string, string> = {};
  const turnOrder: string[] = [];
  let cursor = 0;

  for (const player of players) {
    turnOrder.push(player.id);
    playerNames[player.id] = player.nickname;
    hands[player.id] = shuffled.slice(cursor, cursor + effectiveHandSize);
    cursor += effectiveHandSize;
  }

  const activeCardId = shuffled[cursor]!;
  cursor += 1;
  const drawPile = shuffled.slice(cursor);

  return {
    phase: "playing",
    roundNumber,
    activeCardId,
    drawPile,
    discardPile: [],
    turnOrder,
    turnIndex: 0,
    turnExpiresAt: now + TURN_DURATION_MS,
    hands,
    playerNames,
    lastMove: null,
    recentMoves: [],
    winnerId: null,
    winnerNickname: null,
    totalMoves: 0,
    startedAt: now,
    endedAt: null,
  };
}

function appendMove(recentMoves: readonly GameMove[], move: GameMove): GameMove[] {
  return [move, ...recentMoves].slice(0, MAX_RECENT_MOVES);
}

export function applyPlayCard(
  state: ServerGameState,
  playerId: string,
  cardId: string,
  movieId: string,
  index: RelationshipIndex,
  moviesById: ReadonlyMap<string, Pick<Movie, "movieId" | "title" | "releaseYear">>,
  now: number = Date.now()
): MoveResult {
  if (state.phase !== "playing") {
    return {
      ok: false,
      code: "GAME_NOT_ACTIVE",
      message: "This round has already ended.",
    };
  }

  const currentTurnPlayerId = state.turnOrder[state.turnIndex];
  if (currentTurnPlayerId !== playerId) {
    return {
      ok: false,
      code: "NOT_YOUR_TURN",
      message: "Wait for your turn before playing a card.",
    };
  }

  const hand = state.hands[playerId];
  if (!hand || !hand.includes(cardId)) {
    return {
      ok: false,
      code: "CARD_NOT_IN_HAND",
      message: "That card is not in your hand.",
    };
  }

  const movie = moviesById.get(movieId);
  if (!movie) {
    return {
      ok: false,
      code: "UNKNOWN_MOVIE",
      message: "Select a valid Telugu movie from the catalogue.",
    };
  }

  const connection = validateConnectionMove(index, state.activeCardId, cardId);
  if (!connection.valid) {
    return {
      ok: false,
      code: "NO_CONNECTION",
      message:
        "No verified shared Telugu movie connects your card to the active card. Try another card or draw!",
    };
  }

  if (!connection.sharedMovies.includes(movieId)) {
    return {
      ok: false,
      code: "WRONG_MOVIE",
      message: `"${movie.title}" (${movie.releaseYear}) doesn't verify a connection between those two cards. Try another movie!`,
    };
  }

  const nextHand = hand.filter((id) => id !== cardId);
  const nextHands: Record<string, string[]> = {
    ...state.hands,
    [playerId]: nextHand,
  };
  const nextDiscard = [...state.discardPile, state.activeCardId];
  const nextMoveNumber = state.totalMoves + 1;
  const playerNickname = state.playerNames[playerId] ?? "Player";

  const move: GameMove = {
    moveNumber: nextMoveNumber,
    playerId,
    playerNickname,
    action: "play",
    fromCardId: state.activeCardId,
    toCardId: cardId,
    movieId: movie.movieId,
    movieTitle: movie.title,
    movieYear: movie.releaseYear,
    timestamp: now,
  };

  const didWin = nextHand.length === 0;
  const nextTurnIndex = didWin
    ? state.turnIndex
    : (state.turnIndex + 1) % state.turnOrder.length;

  const nextState: ServerGameState = {
    ...state,
    phase: didWin ? "completed" : "playing",
    activeCardId: cardId,
    discardPile: nextDiscard,
    hands: nextHands,
    turnIndex: nextTurnIndex,
    turnExpiresAt: didWin ? null : now + TURN_DURATION_MS,
    lastMove: move,
    recentMoves: appendMove(state.recentMoves, move),
    winnerId: didWin ? playerId : null,
    winnerNickname: didWin ? playerNickname : null,
    totalMoves: nextMoveNumber,
    endedAt: didWin ? now : null,
  };

  return { ok: true, state: nextState, move };
}

export function applyDrawCard(
  state: ServerGameState,
  playerId: string,
  now: number = Date.now(),
  randomInt: RandomIntFn = cryptoRandomInt
): MoveResult {
  if (state.phase !== "playing") {
    return {
      ok: false,
      code: "GAME_NOT_ACTIVE",
      message: "This round has already ended.",
    };
  }

  const currentTurnPlayerId = state.turnOrder[state.turnIndex];
  if (currentTurnPlayerId !== playerId) {
    return {
      ok: false,
      code: "NOT_YOUR_TURN",
      message: "Wait for your turn before drawing a card.",
    };
  }

  const hand = state.hands[playerId];
  if (!hand) {
    return {
      ok: false,
      code: "PLAYER_NOT_IN_GAME",
      message: "You are not seated in this round.",
    };
  }

  let nextDrawPile = [...state.drawPile];
  let nextDiscardPile = [...state.discardPile];

  if (nextDrawPile.length === 0 && nextDiscardPile.length > 0) {
    nextDrawPile = shuffleDeck(nextDiscardPile, randomInt);
    nextDiscardPile = [];
  }

  const drawnCardId = nextDrawPile.pop() ?? null;
  const nextHand = drawnCardId ? [...hand, drawnCardId] : [...hand];
  const nextMoveNumber = state.totalMoves + 1;
  const playerNickname = state.playerNames[playerId] ?? "Player";

  const move: GameMove = {
    moveNumber: nextMoveNumber,
    playerId,
    playerNickname,
    action: drawnCardId ? "draw" : "pass",
    fromCardId: null,
    toCardId: null,
    movieId: null,
    movieTitle: null,
    movieYear: null,
    timestamp: now,
  };

  const nextState: ServerGameState = {
    ...state,
    drawPile: nextDrawPile,
    discardPile: nextDiscardPile,
    hands: {
      ...state.hands,
      [playerId]: nextHand,
    },
    turnIndex: (state.turnIndex + 1) % state.turnOrder.length,
    turnExpiresAt: now + TURN_DURATION_MS,
    lastMove: move,
    recentMoves: appendMove(state.recentMoves, move),
    totalMoves: nextMoveNumber,
  };

  return { ok: true, state: nextState, move };
}

/**
 * Removes a departing player mid-round, returning their hand to the draw pile.
 * Returns null if fewer than 2 players remain so the room can return to waiting.
 */
export function removePlayerFromGame(
  state: ServerGameState,
  playerId: string,
  randomInt: RandomIntFn = cryptoRandomInt
): ServerGameState | null {
  const seatIndex = state.turnOrder.indexOf(playerId);
  if (seatIndex === -1) return state;

  const remainingOrder = state.turnOrder.filter((id) => id !== playerId);
  if (remainingOrder.length < 2) {
    return null;
  }

  const returnedCards = state.hands[playerId] ?? [];
  const nextHands = { ...state.hands };
  delete nextHands[playerId];
  const nextPlayerNames = { ...state.playerNames };
  delete nextPlayerNames[playerId];

  const nextDrawPile = shuffleDeck([...state.drawPile, ...returnedCards], randomInt);

  let nextTurnIndex = state.turnIndex;
  let nextTurnExpiresAt = state.turnExpiresAt ?? null;
  if (seatIndex < state.turnIndex) {
    nextTurnIndex -= 1;
  } else if (seatIndex === state.turnIndex) {
    nextTurnIndex = state.turnIndex % remainingOrder.length;
    nextTurnExpiresAt = Date.now() + TURN_DURATION_MS;
  }

  return {
    ...state,
    turnOrder: remainingOrder,
    turnIndex: nextTurnIndex,
    turnExpiresAt: nextTurnExpiresAt,
    hands: nextHands,
    playerNames: nextPlayerNames,
    drawPile: nextDrawPile,
  };
}

/**
 * Chooses a valid legal move for a server-controlled cinema bot.
 * Returns null when no card in the bot's hand connects to the active card.
 */
export function chooseBotMove(
  state: ServerGameState,
  botId: string,
  index: RelationshipIndex,
  randomInt: RandomIntFn = cryptoRandomInt
): { cardId: string; movieId: string } | null {
  const hand = state.hands[botId];
  if (!hand || hand.length === 0) return null;

  const legalCards = getLegalMoves(index, state.activeCardId, hand);
  if (legalCards.length === 0) return null;

  const chosenCardId = legalCards[randomInt(legalCards.length)]!;
  const sharedMovies = getSharedMovies(index, state.activeCardId, chosenCardId);
  if (sharedMovies.length === 0) return null;

  const chosenMovieId = sharedMovies[randomInt(sharedMovies.length)]!;
  return { cardId: chosenCardId, movieId: chosenMovieId };
}

export function toPublicGameState(state: ServerGameState): GamePublicState {
  const handCounts: Record<string, number> = {};
  for (const playerId of state.turnOrder) {
    handCounts[playerId] = state.hands[playerId]?.length ?? 0;
  }

  return {
    phase: state.phase,
    roundNumber: state.roundNumber,
    activeCardId: state.activeCardId,
    drawPileCount: state.drawPile.length,
    discardPileCount: state.discardPile.length,
    turnPlayerId:
      state.phase === "playing" ? (state.turnOrder[state.turnIndex] ?? null) : null,
    turnExpiresAt:
      state.phase === "playing" ? (state.turnExpiresAt ?? null) : null,
    turnOrder: state.turnOrder,
    handCounts,
    lastMove: state.lastMove,
    recentMoves: state.recentMoves,
    winnerId: state.winnerId,
    winnerNickname: state.winnerNickname,
    totalMoves: state.totalMoves,
    startedAt: state.startedAt,
    endedAt: state.endedAt,
  };
}
