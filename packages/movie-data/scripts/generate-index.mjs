import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");

const CATEGORY_QUOTAS = {
  hero: 14,
  heroine: 10,
  character_comedian: 8,
  villain: 4,
  director: 6,
  producer: 5,
  music_director: 5,
};

const ACTING_CREDIT_TYPES = new Set([
  "acting_lead",
  "acting_supporting",
  "acting_character",
  "acting_cameo",
  "acting_voice",
  "acting_narration",
  "acting_special_appearance",
]);
const PRODUCER_CREDIT_TYPES = new Set([
  "producer_banner",
  "producer_individual",
  "producer_co_producer",
]);
const NON_QUALIFYING_PRODUCER_CREDIT_TYPES = new Set([
  "producer_executive",
  "presenter",
  "distributor",
]);
const MUSIC_CREDIT_TYPES = new Set([
  "music_soundtrack",
  "music_background_score",
  "music_additional",
  "music_song_contributor",
]);

const DEFAULT_ERA_WEIGHTS = {
  bands: [
    { minYear: 2015, maxYear: 2026, weight: 3 },
    { minYear: 2010, maxYear: 2014, weight: 2 },
    { minYear: 2000, maxYear: 2009, weight: 1 },
  ],
  fallbackWeight: 1,
};

function getEraWeight(year) {
  for (const band of DEFAULT_ERA_WEIGHTS.bands) {
    if (year >= band.minYear && year <= band.maxYear) {
      return band.weight;
    }
  }
  return DEFAULT_ERA_WEIGHTS.fallbackWeight;
}

function isQualifyingCreditForCard(cardCategory, creditType) {
  if (NON_QUALIFYING_PRODUCER_CREDIT_TYPES.has(creditType)) {
    return false;
  }
  if (
    cardCategory === "hero" ||
    cardCategory === "heroine" ||
    cardCategory === "character_comedian" ||
    cardCategory === "villain"
  ) {
    return ACTING_CREDIT_TYPES.has(creditType);
  }
  if (cardCategory === "director") {
    return creditType === "director";
  }
  if (cardCategory === "producer") {
    return PRODUCER_CREDIT_TYPES.has(creditType);
  }
  if (cardCategory === "music_director") {
    return MUSIC_CREDIT_TYPES.has(creditType);
  }
  return false;
}

function readJson(filename) {
  return JSON.parse(readFileSync(resolve(dataDir, filename), "utf8"));
}

function normalizeAlias(value) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function validateSupportingFiles(cardsById, moviesById, errors) {
  // Filmographies (one file per Classic 52 card)
  const filmographyDir = resolve(dataDir, "filmographies");
  if (existsSync(filmographyDir)) {
    const files = readdirSync(filmographyDir).filter((f) => f.endsWith(".json"));
    const seenCardIds = new Set();

    for (const file of files) {
      const record = JSON.parse(readFileSync(resolve(filmographyDir, file), "utf8"));
      if (!cardsById.has(record.cardId)) {
        errors.push(`Filmography ${file} references unknown cardId: ${record.cardId}`);
        continue;
      }
      if (seenCardIds.has(record.cardId)) {
        errors.push(`Duplicate filmography file for cardId: ${record.cardId}`);
      }
      seenCardIds.add(record.cardId);

      const candidateIds = new Set();
      for (const entry of record.entries ?? []) {
        if (candidateIds.has(entry.candidateId)) {
          errors.push(
            `Duplicate candidateId "${entry.candidateId}" in filmography ${record.cardId}`
          );
        }
        candidateIds.add(entry.candidateId);

        if (entry.mappedMovieId !== null && !moviesById.has(entry.mappedMovieId)) {
          errors.push(
            `Filmography ${record.cardId}/${entry.candidateId} maps to unknown movieId: ${entry.mappedMovieId}`
          );
        }
      }
    }

    for (const cardId of cardsById.keys()) {
      if (!seenCardIds.has(cardId)) {
        errors.push(`Missing filmography record file for cardId: ${cardId}`);
      }
    }
  }

  // Duplicate resolutions
  const dupPath = resolve(dataDir, "duplicate-resolutions.json");
  if (existsSync(dupPath)) {
    const resolutions = JSON.parse(readFileSync(dupPath, "utf8"));
    const seen = new Set();
    for (const res of resolutions) {
      if (seen.has(res.resolutionId)) {
        errors.push(`Duplicate resolutionId: ${res.resolutionId}`);
      }
      seen.add(res.resolutionId);
      if (res.canonicalMovieId !== null && !moviesById.has(res.canonicalMovieId)) {
        errors.push(
          `Duplicate resolution ${res.resolutionId} references unknown canonicalMovieId: ${res.canonicalMovieId}`
        );
      }
      for (const relId of res.relatedMovieIds ?? []) {
        if (!moviesById.has(relId)) {
          errors.push(
            `Duplicate resolution ${res.resolutionId} references unknown relatedMovieId: ${relId}`
          );
        }
      }
    }
  }

  // Audit log
  const auditPath = resolve(dataDir, "audit-log.json");
  if (existsSync(auditPath)) {
    const entries = JSON.parse(readFileSync(auditPath, "utf8"));
    const seen = new Set();
    for (const entry of entries) {
      if (seen.has(entry.auditId)) {
        errors.push(`Duplicate auditId: ${entry.auditId}`);
      }
      seen.add(entry.auditId);
    }
  }
}

function buildAndValidate() {
  const cards = readJson("cards.json");
  const movies = readJson("movies.json");
  const credits = readJson("credits.json");

  const errors = [];

  // 1. Validate Classic 52 manifest
  if (cards.length !== 52) {
    errors.push(`Expected exactly 52 cards, found ${cards.length}.`);
  }

  const cardsById = new Map();
  const aliasToCardId = new Map();
  const categoryCounts = {
    hero: 0,
    heroine: 0,
    character_comedian: 0,
    villain: 0,
    director: 0,
    producer: 0,
    music_director: 0,
  };

  for (const card of cards) {
    if (cardsById.has(card.cardId)) {
      errors.push(`Duplicate cardId: ${card.cardId}`);
    }
    cardsById.set(card.cardId, card);
    categoryCounts[card.category] = (categoryCounts[card.category] ?? 0) + 1;

    const names = [card.displayName, ...card.aliases];
    const seenForCard = new Set();
    for (const rawName of names) {
      const normalized = normalizeAlias(rawName);
      if (seenForCard.has(normalized)) {
        errors.push(`Duplicate alias "${rawName}" on card ${card.cardId}`);
      }
      seenForCard.add(normalized);

      const existingOwner = aliasToCardId.get(normalized);
      if (existingOwner && existingOwner !== card.cardId) {
        errors.push(
          `Alias collision "${rawName}" between ${existingOwner} and ${card.cardId}`
        );
      }
      aliasToCardId.set(normalized, card.cardId);
    }
  }

  for (const [category, expected] of Object.entries(CATEGORY_QUOTAS)) {
    const actual = categoryCounts[category] ?? 0;
    if (actual !== expected) {
      errors.push(
        `Category quota mismatch for ${category}: expected ${expected}, found ${actual}.`
      );
    }
  }

  // 2. Validate movies
  const moviesById = new Map();
  let confirmedMovies = 0;
  let partiallyVerifiedMovies = 0;
  let unresolvedMovies = 0;

  for (const movie of movies) {
    if (moviesById.has(movie.movieId)) {
      errors.push(`Duplicate movieId: ${movie.movieId}`);
    }
    if (!movie.sources || movie.sources.length === 0) {
      errors.push(`Movie ${movie.movieId} is missing provenance sources.`);
    }
    moviesById.set(movie.movieId, movie);

    if (movie.verificationStatus === "confirmed") confirmedMovies++;
    else if (movie.verificationStatus === "partially_verified")
      partiallyVerifiedMovies++;
    else unresolvedMovies++;
  }

  // 3. Validate credits & build deduplicated confirmed card-to-movie graph
  const creditIds = new Set();
  const cardToMovieSet = new Map();
  const movieToCardSet = new Map();

  for (const card of cards) {
    cardToMovieSet.set(card.cardId, new Set());
  }
  for (const movie of movies) {
    movieToCardSet.set(movie.movieId, new Set());
  }

  let confirmedCredits = 0;
  let partiallyVerifiedCredits = 0;
  let unresolvedCredits = 0;

  for (const credit of credits) {
    if (creditIds.has(credit.creditId)) {
      errors.push(`Duplicate creditId: ${credit.creditId}`);
    }
    creditIds.add(credit.creditId);

    const movie = moviesById.get(credit.movieId);
    if (!movie) {
      errors.push(
        `Credit ${credit.creditId} references unknown movieId: ${credit.movieId}`
      );
      continue;
    }

    if (!credit.sourceRef || credit.sourceRef.trim().length === 0) {
      errors.push(`Credit ${credit.creditId} is missing sourceRef.`);
    }

    if (credit.cardId !== null && !cardsById.has(credit.cardId)) {
      errors.push(
        `Credit ${credit.creditId} references unknown cardId: ${credit.cardId}`
      );
      continue;
    }

    if (credit.verificationStatus === "confirmed") confirmedCredits++;
    else if (credit.verificationStatus === "partially_verified")
      partiallyVerifiedCredits++;
    else unresolvedCredits++;

    // Only confirmed, card-mapped, category-qualifying credits enter the gameplay graph.
    if (
      credit.verificationStatus === "confirmed" &&
      credit.cardId !== null &&
      movie.verificationStatus !== "unresolved"
    ) {
      const card = cardsById.get(credit.cardId);
      if (isQualifyingCreditForCard(card.category, credit.creditType)) {
        cardToMovieSet.get(card.cardId).add(movie.movieId);
        movieToCardSet.get(movie.movieId).add(card.cardId);
      }
    }
  }

  // 4. Validate supporting filmography, duplicate-resolution, and audit files
  validateSupportingFiles(cardsById, moviesById, errors);

  if (errors.length > 0) {
    console.error("Dataset validation failed:");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  // 5. Produce deterministic sorted maps
  const sortedCardIds = cards.map((c) => c.cardId).sort();
  const sortedMovieIds = movies.map((m) => m.movieId).sort();

  const cardToMovies = {};
  const cardEraWeightedScores = {};
  const cardsWithNoConnections = [];
  let confirmedCardMovieLinks = 0;

  for (const cardId of sortedCardIds) {
    const movieList = Array.from(cardToMovieSet.get(cardId)).sort();
    cardToMovies[cardId] = movieList;
    confirmedCardMovieLinks += movieList.length;

    let eraScore = 0;
    for (const movieId of movieList) {
      eraScore += getEraWeight(moviesById.get(movieId).releaseYear);
    }
    cardEraWeightedScores[cardId] = eraScore;
    if (movieList.length === 0) {
      cardsWithNoConnections.push(cardId);
    }
  }

  const movieToCards = {};
  for (const movieId of sortedMovieIds) {
    movieToCards[movieId] = Array.from(movieToCardSet.get(movieId)).sort();
  }

  const adjacencySets = new Map();
  for (const cardId of sortedCardIds) {
    adjacencySets.set(cardId, new Map());
  }

  for (const movieId of sortedMovieIds) {
    const linkedCards = movieToCards[movieId];
    for (let i = 0; i < linkedCards.length; i++) {
      for (let j = i + 1; j < linkedCards.length; j++) {
        const a = linkedCards[i];
        const b = linkedCards[j];

        const mapA = adjacencySets.get(a);
        if (!mapA.has(b)) mapA.set(b, new Set());
        mapA.get(b).add(movieId);

        const mapB = adjacencySets.get(b);
        if (!mapB.has(a)) mapB.set(a, new Set());
        mapB.get(a).add(movieId);
      }
    }
  }

  const cardAdjacency = {};
  let directedPairCount = 0;
  for (const cardId of sortedCardIds) {
    const neighbors = adjacencySets.get(cardId);
    const sortedNeighborIds = Array.from(neighbors.keys()).sort();
    const entry = {};
    for (const otherId of sortedNeighborIds) {
      entry[otherId] = Array.from(neighbors.get(otherId)).sort();
      directedPairCount++;
    }
    cardAdjacency[cardId] = entry;
  }

  return {
    schemaVersion: 1,
    cardIds: sortedCardIds,
    movieIds: sortedMovieIds,
    cardToMovies,
    movieToCards,
    cardAdjacency,
    stats: {
      totalCards: cards.length,
      totalMovies: movies.length,
      confirmedMovies,
      partiallyVerifiedMovies,
      unresolvedMovies,
      totalCredits: credits.length,
      confirmedCredits,
      partiallyVerifiedCredits,
      unresolvedCredits,
      confirmedCardMovieLinks,
      totalUndirectedCardPairs: directedPairCount / 2,
      cardsWithNoConnections,
      cardEraWeightedScores,
    },
  };
}

const checkOnly = process.argv.includes("--check");
const index = buildAndValidate();
const outputPath = resolve(dataDir, "relationship-index.json");
const serialized = `${JSON.stringify(index, null, 2)}\n`;

// Also maintain ultra-compact runtime movie catalog (no provenance URLs) for browser & Worker.
const allMovies = readJson("movies.json");
const moviesLite = allMovies.map((m) => ({
  movieId: m.movieId,
  title: m.title,
  releaseYear: m.releaseYear,
  language: m.language,
  ...(m.alternateTitles && m.alternateTitles.length > 0
    ? { alternateTitles: m.alternateTitles }
    : {}),
}));
const moviesLitePath = resolve(dataDir, "movies-lite.json");
const moviesLiteSerialized = `${JSON.stringify(moviesLite)}\n`;

if (checkOnly) {
  const existing = readFileSync(outputPath, "utf8");
  if (existing !== serialized) {
    console.error(
      "relationship-index.json is out of date. Run `npm run data:generate --workspace=@tfi-cards/movie-data`."
    );
    process.exit(1);
  }
  const existingLite = existsSync(moviesLitePath)
    ? readFileSync(moviesLitePath, "utf8")
    : "";
  if (existingLite !== moviesLiteSerialized) {
    console.error(
      "movies-lite.json is out of date. Run `npm run data:generate --workspace=@tfi-cards/movie-data`."
    );
    process.exit(1);
  }
  console.log("Dataset and relationship index are valid and up to date.");
} else {
  writeFileSync(outputPath, serialized, "utf8");
  writeFileSync(moviesLitePath, moviesLiteSerialized, "utf8");
  console.log(
    `Generated relationship-index.json & movies-lite.json: ${index.stats.totalCards} cards, ${index.stats.totalMovies} movies, ${index.stats.confirmedCredits} confirmed credits (${index.stats.partiallyVerifiedCredits} partial, ${index.stats.unresolvedCredits} unresolved), ${index.stats.totalUndirectedCardPairs} unique card pairs.`
  );
  if (index.stats.cardsWithNoConnections.length > 0) {
    console.warn(
      `Warning: ${index.stats.cardsWithNoConnections.length} card(s) have no connections: ${index.stats.cardsWithNoConnections.join(", ")}`
    );
  }
}
