import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");
const reportsDir = resolve(dataDir, "reports");
const filmographyDir = resolve(dataDir, "filmographies");

const RESEARCH_CUTOFF = "2026-12-30";

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function emptyEraBreakdown() {
  return {
    y2015_2026: 0,
    y2010_2014: 0,
    y2000_2009: 0,
    pre2000: 0,
  };
}

function eraBucket(year) {
  if (year >= 2015 && year <= 2026) return "y2015_2026";
  if (year >= 2010 && year <= 2014) return "y2010_2014";
  if (year >= 2000 && year <= 2009) return "y2000_2009";
  return "pre2000";
}

function csvEscape(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildReports() {
  const cards = readJson(resolve(dataDir, "cards.json"));
  const movies = readJson(resolve(dataDir, "movies.json"));
  const credits = readJson(resolve(dataDir, "credits.json"));
  const index = readJson(resolve(dataDir, "relationship-index.json"));
  const duplicateResolutions = readJson(
    resolve(dataDir, "duplicate-resolutions.json")
  );

  const moviesById = new Map(movies.map((m) => [m.movieId, m]));

  const globalMoviesByEra = emptyEraBreakdown();
  for (const movie of movies) {
    globalMoviesByEra[eraBucket(movie.releaseYear)]++;
  }

  const filmographyStatusCounts = {};
  let totalRejectedEntries = 0;
  let totalPendingEntries = 0;

  const cardReports = cards.map((card) => {
    const filmography = readJson(resolve(filmographyDir, `${card.cardId}.json`));
    filmographyStatusCounts[filmography.filmographyStatus] =
      (filmographyStatusCounts[filmography.filmographyStatus] ?? 0) + 1;

    totalRejectedEntries += filmography.reconciliation.rejectedEntries;
    totalPendingEntries += filmography.reconciliation.pendingVerification;

    const linkedMovies = index.cardToMovies[card.cardId] ?? [];
    const neighbors = index.cardAdjacency[card.cardId] ?? {};
    const neighborIds = Object.keys(neighbors);

    const moviesByEra = emptyEraBreakdown();
    const connectionsByEra = emptyEraBreakdown();
    let totalConnectionsToOtherCards = 0;
    const connectingMovieSet = new Set();

    for (const movieId of linkedMovies) {
      const movie = moviesById.get(movieId);
      if (movie) {
        moviesByEra[eraBucket(movie.releaseYear)]++;
      }
    }

    for (const otherId of neighborIds) {
      const sharedMovies = neighbors[otherId] ?? [];
      totalConnectionsToOtherCards += sharedMovies.length;
      for (const movieId of sharedMovies) {
        connectingMovieSet.add(movieId);
        const movie = moviesById.get(movieId);
        if (movie) {
          connectionsByEra[eraBucket(movie.releaseYear)]++;
        }
      }
    }

    return {
      cardId: card.cardId,
      displayName: card.displayName,
      category: card.category,
      filmographyStatus: filmography.filmographyStatus,
      totalDistinctMoviesDiscovered: filmography.reconciliation.uniqueCandidates,
      totalVerifiedMovies: linkedMovies.length,
      pendingVerificationMovies: filmography.reconciliation.pendingVerification,
      rejectedEntries: filmography.reconciliation.rejectedEntries,
      totalConnectionsToOtherCards,
      distinctConnectingMovies: connectingMovieSet.size,
      uniqueConnectedCards: neighborIds.length,
      weightedConnectionScore: index.stats.cardEraWeightedScores[card.cardId] ?? 0,
      moviesByEra,
      connectionsByEra,
    };
  });

  const unresolvedOrPartialCredits = credits
    .filter((c) => c.verificationStatus !== "confirmed")
    .map((c) => ({
      creditId: c.creditId,
      movieId: c.movieId,
      cardId: c.cardId,
      creditType: c.creditType,
      creditedName: c.creditedName,
      verificationStatus: c.verificationStatus,
      ...(c.notes ? { notes: c.notes } : {}),
    }));

  const report = {
    schemaVersion: 1,
    researchCutoff: RESEARCH_CUTOFF,
    totals: {
      totalCards: cards.length,
      totalUniqueMovies: movies.length,
      verifiedMovies: index.stats.confirmedMovies,
      partiallyVerifiedMovies: index.stats.partiallyVerifiedMovies,
      unresolvedMovies: index.stats.unresolvedMovies,
      totalCredits: credits.length,
      confirmedCredits: index.stats.confirmedCredits,
      partiallyVerifiedCredits: index.stats.partiallyVerifiedCredits,
      unresolvedCredits: index.stats.unresolvedCredits,
      totalRejectedFilmographyEntries: totalRejectedEntries,
      totalPendingFilmographyEntries: totalPendingEntries,
      totalUndirectedCardPairs: index.stats.totalUndirectedCardPairs,
      cardsWithNoConnections: index.stats.cardsWithNoConnections,
      moviesByEra: globalMoviesByEra,
      filmographyStatusCounts,
    },
    cards: cardReports,
    unresolvedOrPartialCredits,
    duplicateResolutionsCount: duplicateResolutions.length,
    needsReviewDuplicatesCount: duplicateResolutions.filter(
      (r) => r.decision === "needs_review"
    ).length,
  };

  mkdirSync(reportsDir, { recursive: true });
  writeFileSync(
    resolve(reportsDir, "reconciliation-report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );

  // Machine-readable CSV: per-card coverage
  const coverageHeaders = [
    "cardId",
    "displayName",
    "category",
    "filmographyStatus",
    "totalDistinctMoviesDiscovered",
    "totalVerifiedMovies",
    "pendingVerificationMovies",
    "rejectedEntries",
    "totalConnectionsToOtherCards",
    "distinctConnectingMovies",
    "uniqueConnectedCards",
    "weightedConnectionScore",
    "movies_2015_2026",
    "movies_2010_2014",
    "movies_2000_2009",
    "movies_pre2000",
    "connections_2015_2026",
    "connections_2010_2014",
    "connections_2000_2009",
    "connections_pre2000",
  ];
  const coverageRows = cardReports.map((c) =>
    [
      c.cardId,
      c.displayName,
      c.category,
      c.filmographyStatus,
      c.totalDistinctMoviesDiscovered,
      c.totalVerifiedMovies,
      c.pendingVerificationMovies,
      c.rejectedEntries,
      c.totalConnectionsToOtherCards,
      c.distinctConnectingMovies,
      c.uniqueConnectedCards,
      c.weightedConnectionScore,
      c.moviesByEra.y2015_2026,
      c.moviesByEra.y2010_2014,
      c.moviesByEra.y2000_2009,
      c.moviesByEra.pre2000,
      c.connectionsByEra.y2015_2026,
      c.connectionsByEra.y2010_2014,
      c.connectionsByEra.y2000_2009,
      c.connectionsByEra.pre2000,
    ]
      .map(csvEscape)
      .join(",")
  );
  writeFileSync(
    resolve(reportsDir, "card-coverage.csv"),
    `${[coverageHeaders.join(","), ...coverageRows].join("\n")}\n`,
    "utf8"
  );

  // Machine-readable CSV: credit review export
  const creditHeaders = [
    "creditId",
    "movieId",
    "title",
    "releaseYear",
    "cardId",
    "creditType",
    "creditedName",
    "roleOrContribution",
    "verificationStatus",
    "sourceRef",
    "notes",
  ];
  const creditRows = credits.map((cr) => {
    const movie = moviesById.get(cr.movieId);
    return [
      cr.creditId,
      cr.movieId,
      movie?.title ?? "",
      movie?.releaseYear ?? "",
      cr.cardId ?? "",
      cr.creditType,
      cr.creditedName,
      cr.roleOrContribution ?? "",
      cr.verificationStatus,
      cr.sourceRef,
      cr.notes ?? "",
    ]
      .map(csvEscape)
      .join(",");
  });
  writeFileSync(
    resolve(reportsDir, "review-credits.csv"),
    `${[creditHeaders.join(","), ...creditRows].join("\n")}\n`,
    "utf8"
  );

  console.log(
    `Generated reports in data/reports/: reconciliation-report.json, card-coverage.csv, review-credits.csv (${cardReports.length} cards, ${movies.length} movies, ${credits.length} credits).`
  );
}

buildReports();
