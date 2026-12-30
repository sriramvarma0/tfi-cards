import type { Card, Movie } from "@tfi-cards/shared-types";
import cardsJson from "../data/cards.json";
import moviesJson from "../data/movies.json";

/**
 * Lightweight browser-facing catalog export containing only cards and movies
 * (excludes credits.json, relationship-index.json, audit-log.json, and
 * duplicate-resolutions.json so the web bundle stays small and fast).
 */
export const CLASSIC_52_CARDS = cardsJson as readonly Card[];
export const MOVIES = moviesJson as readonly Movie[];

export function indexByCardId(cards: readonly Card[]): Map<string, Card> {
  return new Map(cards.map((c) => [c.cardId, c]));
}
