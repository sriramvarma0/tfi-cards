import {
  DEFAULT_ERA_WEIGHTS,
  type EraWeightConfig,
  type Movie,
  type RelationshipIndex,
} from "@tfi-cards/shared-types";

export interface MoveValidationResult {
  valid: boolean;
  sharedMovies: readonly string[];
  reason?: string;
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

export function hasValidConnection(
  index: RelationshipIndex,
  cardA: string,
  cardB: string
): boolean {
  return getSharedMovies(index, cardA, cardB).length > 0;
}

export function getLegalMoves(
  index: RelationshipIndex,
  activeCardId: string,
  candidateCardIds: readonly string[]
): string[] {
  const seen = new Set<string>();
  const legal: string[] = [];

  for (const candidateId of candidateCardIds) {
    if (seen.has(candidateId) || candidateId === activeCardId) continue;
    if (hasValidConnection(index, activeCardId, candidateId)) {
      seen.add(candidateId);
      legal.push(candidateId);
    }
  }

  return legal;
}

/**
 * Pure server-authoritative move validation check between the active card
 * and a player-submitted card.
 */
export function validateConnectionMove(
  index: RelationshipIndex,
  activeCardId: string,
  playedCardId: string
): MoveValidationResult {
  if (!index.cardIds.includes(activeCardId)) {
    return {
      valid: false,
      sharedMovies: [],
      reason: `Unknown active card: ${activeCardId}`,
    };
  }

  if (!index.cardIds.includes(playedCardId)) {
    return {
      valid: false,
      sharedMovies: [],
      reason: `Unknown played card: ${playedCardId}`,
    };
  }

  if (activeCardId === playedCardId) {
    return {
      valid: false,
      sharedMovies: [],
      reason: "Cannot connect a card to itself.",
    };
  }

  const sharedMovies = getSharedMovies(index, activeCardId, playedCardId);
  if (sharedMovies.length === 0) {
    return {
      valid: false,
      sharedMovies: [],
      reason: "No verified shared movie connects these two cards.",
    };
  }

  return { valid: true, sharedMovies };
}

/**
 * Evaluates a movie's era-priority weight for dataset density analysis.
 * Does not invalidate genuine older movie connections.
 */
export function getMovieEraWeight(
  releaseYear: number,
  config: EraWeightConfig = DEFAULT_ERA_WEIGHTS
): number {
  for (const band of config.bands) {
    if (releaseYear >= band.minYear && releaseYear <= band.maxYear) {
      return band.weight;
    }
  }
  return config.fallbackWeight;
}

export function computeCardEraScore(
  index: RelationshipIndex,
  moviesById: ReadonlyMap<string, Pick<Movie, "releaseYear">>,
  cardId: string,
  config: EraWeightConfig = DEFAULT_ERA_WEIGHTS
): number {
  let score = 0;
  for (const movieId of getMoviesForCard(index, cardId)) {
    const movie = moviesById.get(movieId);
    if (movie) {
      score += getMovieEraWeight(movie.releaseYear, config);
    }
  }
  return score;
}
