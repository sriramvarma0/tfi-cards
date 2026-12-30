import type {
  Card,
  Credit,
  Movie,
  RelationshipIndex,
} from "@tfi-cards/shared-types";

export function normalizeEntityName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildAliasMap(cards: readonly Card[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const card of cards) {
    for (const candidate of [card.displayName, ...card.aliases]) {
      map.set(normalizeEntityName(candidate), card.cardId);
    }
  }
  return map;
}

export function resolveCardIdByAlias(
  aliasMap: ReadonlyMap<string, string>,
  rawName: string
): string | null {
  return aliasMap.get(normalizeEntityName(rawName)) ?? null;
}

export function getMoviesForCard(
  index: RelationshipIndex,
  cardId: string
): readonly string[] {
  return index.cardToMovies[cardId] ?? [];
}

export function getCardsForMovie(
  index: RelationshipIndex,
  movieId: string
): readonly string[] {
  return index.movieToCards[movieId] ?? [];
}

export function getSharedMovies(
  index: RelationshipIndex,
  cardA: string,
  cardB: string
): readonly string[] {
  if (cardA === cardB) return [];
  return index.cardAdjacency[cardA]?.[cardB] ?? [];
}

export function hasCardConnection(
  index: RelationshipIndex,
  cardA: string,
  cardB: string
): boolean {
  return getSharedMovies(index, cardA, cardB).length > 0;
}

export function indexByMovieId(movies: readonly Movie[]): Map<string, Movie> {
  return new Map(movies.map((m) => [m.movieId, m]));
}

export function indexByCardId(cards: readonly Card[]): Map<string, Card> {
  return new Map(cards.map((c) => [c.cardId, c]));
}

export function getCreditsForMovie(
  credits: readonly Credit[],
  movieId: string
): Credit[] {
  return credits.filter((c) => c.movieId === movieId);
}
