import type { Card, Movie, RelationshipIndex } from "@tfi-cards/shared-types";
import cardsJson from "../data/cards.json";
import moviesLiteJson from "../data/movies-lite.json";
import relationshipIndexJson from "../data/relationship-index.json";

export type MovieSummary = Pick<
  Movie,
  "movieId" | "title" | "releaseYear" | "language" | "alternateTitles"
>;

/**
 * Lightweight Cloudflare Worker runtime export containing only cards, compact
 * movie titles/years (without provenance URLs), and the prebuilt relationship
 * index. Excludes credits.json, audit-log.json, and duplicate-resolutions.json
 * to keep Worker upload size minimal and cold starts fast.
 */
export const CLASSIC_52_CARDS = cardsJson as readonly Card[];
export const MOVIES = moviesLiteJson as readonly MovieSummary[];
export const RELATIONSHIP_INDEX = relationshipIndexJson as RelationshipIndex;

export function indexByMovieId<T extends { movieId: string }>(
  movies: readonly T[]
): Map<string, T> {
  return new Map(movies.map((m) => [m.movieId, m]));
}
