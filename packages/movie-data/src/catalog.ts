import type { Card, Movie } from "@tfi-cards/shared-types";
import cardsJson from "../data/cards.json";
import moviesLiteJson from "../data/movies-lite.json";

export type MovieSummary = Pick<
  Movie,
  "movieId" | "title" | "releaseYear" | "language" | "alternateTitles"
>;

/**
 * Lightweight browser-facing catalog export containing only cards and compact
 * movie metadata (excludes provenance sources, credits.json,
 * relationship-index.json, audit-log.json, and duplicate-resolutions.json so
 * the web bundle stays small and fast).
 */
export const CLASSIC_52_CARDS = cardsJson as readonly Card[];
export const MOVIES = moviesLiteJson as readonly MovieSummary[];

export function indexByCardId(cards: readonly Card[]): Map<string, Card> {
  return new Map(cards.map((c) => [c.cardId, c]));
}
