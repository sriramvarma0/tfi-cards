import type { Movie, RelationshipIndex } from "@tfi-cards/shared-types";
import { describe, expect, it } from "vitest";
import {
  applyDrawCard,
  applyPlayCard,
  chooseBotMove,
  createNewGame,
  removePlayerFromGame,
  shuffleDeck,
  toPublicGameState,
} from "./gameplay";

const TEST_INDEX: RelationshipIndex = {
  schemaVersion: 1,
  cardIds: ["hero-a", "hero-b", "dir-a", "music-a", "solo-x", "extra-1", "extra-2"],
  movieIds: ["movie-1", "movie-2"],
  cardToMovies: {
    "hero-a": ["movie-1", "movie-2"],
    "hero-b": ["movie-1"],
    "dir-a": ["movie-1"],
    "music-a": ["movie-2"],
    "solo-x": [],
    "extra-1": ["movie-1"],
    "extra-2": ["movie-2"],
  },
  movieToCards: {
    "movie-1": ["hero-a", "hero-b", "dir-a", "extra-1"],
    "movie-2": ["hero-a", "music-a", "extra-2"],
  },
  cardAdjacency: {
    "hero-a": {
      "hero-b": ["movie-1"],
      "dir-a": ["movie-1"],
      "music-a": ["movie-2"],
      "extra-1": ["movie-1"],
      "extra-2": ["movie-2"],
    },
    "hero-b": {
      "hero-a": ["movie-1"],
      "dir-a": ["movie-1"],
      "extra-1": ["movie-1"],
    },
    "dir-a": {
      "hero-a": ["movie-1"],
      "hero-b": ["movie-1"],
      "extra-1": ["movie-1"],
    },
    "music-a": {
      "hero-a": ["movie-2"],
      "extra-2": ["movie-2"],
    },
    "extra-1": {
      "hero-a": ["movie-1"],
      "hero-b": ["movie-1"],
      "dir-a": ["movie-1"],
    },
    "extra-2": {
      "hero-a": ["movie-2"],
      "music-a": ["movie-2"],
    },
  },
  stats: {
    totalCards: 7,
    totalMovies: 2,
    confirmedMovies: 2,
    partiallyVerifiedMovies: 0,
    unresolvedMovies: 0,
    totalCredits: 7,
    confirmedCredits: 7,
    partiallyVerifiedCredits: 0,
    unresolvedCredits: 0,
    confirmedCardMovieLinks: 7,
    totalUndirectedCardPairs: 8,
    cardsWithNoConnections: ["solo-x"],
    cardEraWeightedScores: {},
  },
};

const MOVIES_BY_ID = new Map<string, Pick<Movie, "movieId" | "title" | "releaseYear">>([
  ["movie-1", { movieId: "movie-1", title: "RRR", releaseYear: 2022 }],
  ["movie-2", { movieId: "movie-2", title: "Pushpa", releaseYear: 2021 }],
]);

const deterministicZero = () => 0;

describe("gameplay engine", () => {
  it("shuffles without losing or duplicating cards", () => {
    const deck = ["a", "b", "c", "d", "e"];
    const shuffled = shuffleDeck(deck, () => 0);
    expect(shuffled).toHaveLength(deck.length);
    expect([...shuffled].sort()).toEqual([...deck].sort());
  });

  it("deals hands cleanly and keeps hands out of public state", () => {
    const game = createNewGame({
      players: [
        { id: "p1", nickname: "Alice" },
        { id: "p2", nickname: "Bob" },
      ],
      deckCardIds: TEST_INDEX.cardIds,
      handSize: 2,
      now: 1000,
      randomInt: deterministicZero,
    });

    expect(game.hands.p1).toHaveLength(2);
    expect(game.hands.p2).toHaveLength(2);
    expect(game.drawPile).toHaveLength(2);
    expect(game.activeCardId).toBeTruthy();

    const pub = toPublicGameState(game);
    expect(pub.handCounts).toEqual({ p1: 2, p2: 2 });
    expect(pub.drawPileCount).toBe(2);
    expect("hands" in pub).toBe(false);
    expect("drawPile" in pub).toBe(false);
  });

  it("accepts a valid move and rotates turn", () => {
    const state = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: ["extra-1"],
      discardPile: [],
      turnOrder: ["p1", "p2"],
      turnIndex: 0,
      hands: {
        p1: ["hero-b", "music-a"],
        p2: ["dir-a"],
      },
      playerNames: { p1: "Alice", p2: "Bob" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 0,
      startedAt: 100,
      endedAt: null,
    };

    const result = applyPlayCard(state, "p1", "hero-b", "movie-1", TEST_INDEX, MOVIES_BY_ID, 200);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.activeCardId).toBe("hero-b");
    expect(result.state.hands.p1).toEqual(["music-a"]);
    expect(result.state.discardPile).toEqual(["hero-a"]);
    expect(result.state.turnIndex).toBe(1);
    expect(result.move.movieTitle).toBe("RRR");
    expect(result.state.phase).toBe("playing");
  });

  it("rejects wrong turns, missing cards, unlinked cards, and wrong movies", () => {
    const state = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: [],
      discardPile: [],
      turnOrder: ["p1", "p2"],
      turnIndex: 0,
      hands: {
        p1: ["hero-b", "solo-x"],
        p2: ["dir-a"],
      },
      playerNames: { p1: "Alice", p2: "Bob" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 0,
      startedAt: 100,
      endedAt: null,
    };

    const wrongTurn = applyPlayCard(state, "p2", "dir-a", "movie-1", TEST_INDEX, MOVIES_BY_ID);
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.code).toBe("NOT_YOUR_TURN");

    const notInHand = applyPlayCard(state, "p1", "dir-a", "movie-1", TEST_INDEX, MOVIES_BY_ID);
    expect(notInHand.ok).toBe(false);
    if (!notInHand.ok) expect(notInHand.code).toBe("CARD_NOT_IN_HAND");

    const noConnection = applyPlayCard(state, "p1", "solo-x", "movie-1", TEST_INDEX, MOVIES_BY_ID);
    expect(noConnection.ok).toBe(false);
    if (!noConnection.ok) expect(noConnection.code).toBe("NO_CONNECTION");

    const wrongMovie = applyPlayCard(state, "p1", "hero-b", "movie-2", TEST_INDEX, MOVIES_BY_ID);
    expect(wrongMovie.ok).toBe(false);
    if (!wrongMovie.ok) expect(wrongMovie.code).toBe("WRONG_MOVIE");
  });

  it("declares winner when a player plays their last card", () => {
    const state = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: [],
      discardPile: [],
      turnOrder: ["p1", "p2"],
      turnIndex: 0,
      hands: {
        p1: ["music-a"],
        p2: ["dir-a"],
      },
      playerNames: { p1: "Alice", p2: "Bob" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 3,
      startedAt: 100,
      endedAt: null,
    };

    const result = applyPlayCard(state, "p1", "music-a", "movie-2", TEST_INDEX, MOVIES_BY_ID, 500);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.phase).toBe("completed");
    expect(result.state.winnerId).toBe("p1");
    expect(result.state.winnerNickname).toBe("Alice");
    expect(result.state.endedAt).toBe(500);
  });

  it("draws cards and reshuffles discard pile when draw pile runs empty", () => {
    const state = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: [],
      discardPile: ["extra-1", "extra-2"],
      turnOrder: ["p1", "p2"],
      turnIndex: 0,
      hands: {
        p1: ["solo-x"],
        p2: ["dir-a"],
      },
      playerNames: { p1: "Alice", p2: "Bob" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 2,
      startedAt: 100,
      endedAt: null,
    };

    const result = applyDrawCard(state, "p1", 300, deterministicZero);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.move.action).toBe("draw");
    expect(result.state.hands.p1).toHaveLength(2);
    expect(result.state.discardPile).toEqual([]);
    expect(result.state.drawPile).toHaveLength(1);
    expect(result.state.turnIndex).toBe(1);
  });

  it("handles mid-round departures and resets game when < 2 players remain", () => {
    const state = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: ["extra-1"],
      discardPile: [],
      turnOrder: ["p1", "p2", "p3"],
      turnIndex: 1,
      hands: {
        p1: ["hero-b"],
        p2: ["dir-a"],
        p3: ["music-a"],
      },
      playerNames: { p1: "Alice", p2: "Bob", p3: "Charan" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 1,
      startedAt: 100,
      endedAt: null,
    };

    const afterFirstLeave = removePlayerFromGame(state, "p2", deterministicZero);
    expect(afterFirstLeave).not.toBeNull();
    expect(afterFirstLeave?.turnOrder).toEqual(["p1", "p3"]);
    expect(afterFirstLeave?.drawPile).toHaveLength(2);

    const afterSecondLeave = removePlayerFromGame(afterFirstLeave!, "p3", deterministicZero);
    expect(afterSecondLeave).toBeNull();
  });

  it("bot chooses a valid move when available and null otherwise", () => {
    const base = {
      phase: "playing" as const,
      roundNumber: 1,
      activeCardId: "hero-a",
      drawPile: [],
      discardPile: [],
      turnOrder: ["p1", "bot"],
      turnIndex: 1,
      hands: {
        p1: ["dir-a"],
        bot: ["solo-x", "music-a"],
      },
      playerNames: { p1: "Alice", bot: "SSR Bot" },
      lastMove: null,
      recentMoves: [],
      winnerId: null,
      winnerNickname: null,
      totalMoves: 0,
      startedAt: 100,
      endedAt: null,
    };

    const move = chooseBotMove(base, "bot", TEST_INDEX, deterministicZero);
    expect(move).toEqual({ cardId: "music-a", movieId: "movie-2" });

    const none = chooseBotMove(
      { ...base, hands: { p1: ["dir-a"], bot: ["solo-x"] } },
      "bot",
      TEST_INDEX,
      deterministicZero
    );
    expect(none).toBeNull();
  });
});
