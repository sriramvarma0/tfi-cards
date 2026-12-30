import { MOVIES, RELATIONSHIP_INDEX } from "@tfi-cards/movie-data";
import { describe, expect, it } from "vitest";
import {
  computeCardEraScore,
  getLegalMoves,
  getMovieEraWeight,
  hasValidConnection,
  validateConnectionMove,
} from "./connections";

describe("game-engine connection validation", () => {
  it("validates legal connections and rejects invalid or self-connections", () => {
    const valid = validateConnectionMove(
      RELATIONSHIP_INDEX,
      "jr-ntr",
      "ss-rajamouli"
    );
    expect(valid.valid).toBe(true);
    expect(valid.sharedMovies).toContain("rrr-2022");

    const selfMove = validateConnectionMove(
      RELATIONSHIP_INDEX,
      "prabhas",
      "prabhas"
    );
    expect(selfMove.valid).toBe(false);

    const unknownMove = validateConnectionMove(
      RELATIONSHIP_INDEX,
      "prabhas",
      "non-existent-card"
    );
    expect(unknownMove.valid).toBe(false);

    // Anirudh has no shared confirmed movie with Vyjayanthi Movies in our dataset.
    expect(
      hasValidConnection(RELATIONSHIP_INDEX, "anirudh-ravichander", "vyjayanthi-movies")
    ).toBe(false);
    expect(
      validateConnectionMove(
        RELATIONSHIP_INDEX,
        "anirudh-ravichander",
        "vyjayanthi-movies"
      ).valid
    ).toBe(false);
  });

  it("filters legal moves from a player's hand cleanly", () => {
    const hand = [
      "ram-charan",
      "sithara-entertainments",
      "vyjayanthi-movies",
      "mm-keeravani",
      "ram-charan", // duplicate in candidate hand should dedupe
    ];
    const legal = getLegalMoves(RELATIONSHIP_INDEX, "ss-rajamouli", hand);
    // Student No: 1 (2001) genuinely connects S. S. Rajamouli and Vyjayanthi Movies.
    expect(legal).toEqual(["ram-charan", "vyjayanthi-movies", "mm-keeravani"]);
  });

  it("applies configured movie-era evaluation weights without dropping older films", () => {
    expect(getMovieEraWeight(2024)).toBe(3);
    expect(getMovieEraWeight(2015)).toBe(3);
    expect(getMovieEraWeight(2014)).toBe(2);
    expect(getMovieEraWeight(2010)).toBe(2);
    expect(getMovieEraWeight(2009)).toBe(1);
    expect(getMovieEraWeight(2002)).toBe(1);

    const moviesById = new Map(MOVIES.map((m) => [m.movieId, m]));
    expect(
      computeCardEraScore(RELATIONSHIP_INDEX, moviesById, "prakash-raj")
    ).toBe(RELATIONSHIP_INDEX.stats.cardEraWeightedScores["prakash-raj"]);
  });
});
