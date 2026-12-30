import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");
const rawDir = resolve(dataDir, "filmographies-raw");
const filmographyDir = resolve(dataDir, "filmographies");
const reportsDir = resolve(dataDir, "reports");
const perCardReportDir = resolve(reportsDir, "cards");

const RESEARCH_CUTOFF = "2026-12-30";

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function normalizeTitle(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/['"`.,:;!?()[\]{}–—]/g, " ")
    .replace(/&/g, " and ")
    .replace(/[-_/]/g, " ")
    .replace(/\bpart\s+i\b/g, "part 1")
    .replace(/\bpart\s+ii\b/g, "part 2")
    .replace(/\bthe\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function skeleton(raw) {
  return normalizeTitle(raw)
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/uu/g, "u")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/bh/g, "b")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/\s+/g, "");
}

function main() {
  const cards = readJson(resolve(dataDir, "cards.json"));
  const movies = readJson(resolve(dataDir, "movies.json"));
  const credits = readJson(resolve(dataDir, "credits.json"));
  const index = readJson(resolve(dataDir, "relationship-index.json"));
  const duplicateResolutions = readJson(resolve(dataDir, "duplicate-resolutions.json"));

  const resolvedAltMap = new Map();
  for (const res of duplicateResolutions) {
    if (res.decision === "merged" && res.canonicalMovieId && res.releaseYear) {
      for (const alt of res.alternateTitles ?? []) {
        resolvedAltMap.set(`${normalizeTitle(alt)}::${res.releaseYear}`, res.canonicalMovieId);
      }
    }
  }

  const moviesById = new Map(movies.map((m) => [m.movieId, m]));

  mkdirSync(perCardReportDir, { recursive: true });

  const perCardSummaries = [];
  const allPendingCandidates = [];
  let totalWikidataRawCandidates = 0;
  let totalMatchedConfirmed = 0;
  let totalOnlyInWikidata = 0;
  let totalOnlyInCanonical = 0;
  let totalFuzzyAlternateCandidates = 0;
  let totalEligiblePending = 0;
  let totalUncertainEligibility = 0;

  for (const card of cards) {
    const filmography = readJson(resolve(filmographyDir, `${card.cardId}.json`));
    const rawPath = resolve(rawDir, `${card.cardId}.wikidata.json`);
    const hasWikidata = existsSync(rawPath);
    const wikidata = hasWikidata ? readJson(rawPath) : null;

    // Canonical movies linked to this card (confirmed + partial/unresolved credits)
    const cardCredits = credits.filter((c) => c.cardId === card.cardId);
    const canonicalMovieIds = Array.from(
      new Set(cardCredits.map((c) => c.movieId))
    ).sort();

    const canonicalByNormYear = new Map();
    const canonicalBySkelYear = new Map();
    const canonicalByFuzzyAlt = new Map();
    for (const movieId of canonicalMovieIds) {
      const m = moviesById.get(movieId);
      if (!m) continue;
      canonicalByNormYear.set(`${normalizeTitle(m.title)}::${m.releaseYear}`, m);
      canonicalBySkelYear.set(`${skeleton(m.title)}::${m.releaseYear}`, m);
      // Allow short prefix title match (e.g. "F3" -> "F3: Fun and Frustration") ONLY for same year
      const prefix = m.title.split(":")[0]?.trim();
      if (prefix && prefix.length >= 2) {
        canonicalByFuzzyAlt.set(`${normalizeTitle(prefix)}::${m.releaseYear}`, m);
      }
      // Handle minor "uloo" vs "uloo"/"loo" transliteration drift inside same year
      canonicalBySkelYear.set(
        `${skeleton(m.title).replace(/ul/g, "l")}::${m.releaseYear}`,
        m
      );
    }

    const matchedCanonicalIds = new Set();
    const inWikidataNotCanonical = [];
    const fuzzyAlternateMatches = [];
    const seenRawKeys = new Set();

    const wikidataCandidates = wikidata?.candidates ?? [];
    totalWikidataRawCandidates += wikidataCandidates.length;

    for (const cand of wikidataCandidates) {
      const title = cand.title ?? "";
      const year = cand.releaseYear ?? null;

      // Filter obvious raw QID labels without English/Telugu title or unreleased > cutoff
      const isQidOnly = /^Q\d+$/.test(title.trim());
      const isFuture = year !== null && year > 2026;
      const key = `${normalizeTitle(title)}::${year ?? "unknown"}`;

      if (seenRawKeys.has(key)) continue;
      seenRawKeys.add(key);

      if (isFuture) {
        continue; // Exclude unreleased future projects (> 2026)
      }

      const exactMatch =
        year !== null
          ? canonicalByNormYear.get(key) ??
            (resolvedAltMap.has(key)
              ? moviesById.get(resolvedAltMap.get(key))
              : undefined)
          : undefined;
      if (exactMatch && canonicalMovieIds.includes(exactMatch.movieId)) {
        matchedCanonicalIds.add(exactMatch.movieId);
        totalMatchedConfirmed++;
        continue;
      }

      const fuzzyMatch =
        year !== null
          ? canonicalBySkelYear.get(`${skeleton(title)}::${year}`) ??
            canonicalBySkelYear.get(`${skeleton(title).replace(/ul/g, "l")}::${year}`) ??
            canonicalByFuzzyAlt.get(`${normalizeTitle(title)}::${year}`)
          : undefined;
      if (fuzzyMatch) {
        matchedCanonicalIds.add(fuzzyMatch.movieId);
        fuzzyAlternateMatches.push({
          wikidataTitle: title,
          canonicalMovieId: fuzzyMatch.movieId,
          canonicalTitle: fuzzyMatch.title,
          releaseYear: year,
          wikidataFilmUri: cand.wikidataFilmUri,
          note: "Possible alternate transliteration/spelling — review before merging.",
        });
        totalFuzzyAlternateCandidates++;
        continue;
      }

      const eligibilityNote = isQidOnly
        ? "Missing English/Telugu title label in Wikidata"
        : year === null
          ? "Missing release year in Wikidata"
          : "Needs corroboration from official credits or second independent source";

      if (isQidOnly || year === null) {
        totalUncertainEligibility++;
      } else {
        totalEligiblePending++;
      }

      const pendingItem = {
        cardId: card.cardId,
        displayName: card.displayName,
        title,
        releaseYear: year,
        wikidataProperty: cand.wikidataProperty,
        wikidataFilmUri: cand.wikidataFilmUri,
        eligibilityStatus: isQidOnly || year === null ? "uncertain" : "pending_corroboration",
        note: eligibilityNote,
      };
      inWikidataNotCanonical.push(pendingItem);
      allPendingCandidates.push(pendingItem);
    }

    const inCanonicalNotWikidata = [];
    for (const movieId of canonicalMovieIds) {
      if (!matchedCanonicalIds.has(movieId)) {
        const m = moviesById.get(movieId);
        inCanonicalNotWikidata.push({
          movieId,
          title: m?.title ?? movieId,
          releaseYear: m?.releaseYear ?? null,
          reason: hasWikidata
            ? "Present in canonical Wikipedia-verified dataset, not returned by Wikidata Telugu SPARQL (check language tag P364 or producer property)."
            : "No Wikidata raw snapshot collected yet.",
        });
        totalOnlyInCanonical++;
      }
    }

    totalOnlyInWikidata += inWikidataNotCanonical.length;

    const cardReport = {
      cardId: card.cardId,
      displayName: card.displayName,
      category: card.category,
      researchCutoff: RESEARCH_CUTOFF,
      filmographyStatus: filmography.filmographyStatus,
      wikidataQid: wikidata?.wikidataQid ?? filmography.wikidataQid ?? null,
      sources: [
        {
          sourceName: "Canonical verified dataset (Wikipedia film pages + corroborated sources)",
          movieCount: canonicalMovieIds.length,
        },
        ...(hasWikidata
          ? [
              {
                sourceName: "Wikidata SPARQL (Telugu films P364=Q8097)",
                url: `https://www.wikidata.org/wiki/${wikidata.wikidataQid}`,
                fetchedAt: wikidata.fetchedAt,
                rawCandidateCount: wikidataCandidates.length,
                deduplicatedCandidateCount: seenRawKeys.size,
              },
            ]
          : []),
      ],
      canonicalMovies: canonicalMovieIds.map((movieId) => {
        const m = moviesById.get(movieId);
        const relCredits = cardCredits.filter((c) => c.movieId === movieId);
        return {
          movieId,
          title: m?.title ?? movieId,
          releaseYear: m?.releaseYear ?? null,
          creditTypes: relCredits.map((c) => c.creditType),
          verificationStatuses: relCredits.map((c) => c.verificationStatus),
          sources: m?.sources ?? [],
        };
      }),
      reconciliation: {
        matchedAcrossSources: matchedCanonicalIds.size,
        inWikidataNotCanonicalCount: inWikidataNotCanonical.length,
        inCanonicalNotWikidataCount: inCanonicalNotWikidata.length,
        fuzzyAlternateMatchesCount: fuzzyAlternateMatches.length,
        uniqueConnectedCards: Object.keys(index.cardAdjacency[card.cardId] ?? {}).length,
      },
      fuzzyAlternateMatches,
      inCanonicalNotWikidata,
      inWikidataNotCanonical,
      notes:
        "Never auto-promotes Wikidata rows to confirmed. Use official credits/trailers or established filmography databases to corroborate before adding to movies.json/credits.json.",
    };

    writeFileSync(
      resolve(perCardReportDir, `${card.cardId}.json`),
      `${JSON.stringify(cardReport, null, 2)}\n`,
      "utf8"
    );

    perCardSummaries.push({
      cardId: card.cardId,
      displayName: card.displayName,
      category: card.category,
      filmographyStatus: filmography.filmographyStatus,
      wikidataQid: cardReport.wikidataQid,
      canonicalMovieCount: canonicalMovieIds.length,
      wikidataUniqueCandidates: seenRawKeys.size,
      matchedAcrossSources: matchedCanonicalIds.size,
      onlyInWikidata: inWikidataNotCanonical.length,
      onlyInCanonical: inCanonicalNotWikidata.length,
      fuzzyAlternateMatches: fuzzyAlternateMatches.length,
      uniqueConnectedCards: cardReport.reconciliation.uniqueConnectedCards,
    });
  }

  const sourceReconciliationReport = {
    schemaVersion: 1,
    researchCutoff: RESEARCH_CUTOFF,
    totals: {
      totalCards: cards.length,
      cardsWithWikidataSnapshot: perCardSummaries.filter((c) => c.wikidataUniqueCandidates > 0 || c.wikidataQid !== null).length,
      cardsNotYetFullyReconciled: perCardSummaries.filter((c) => c.filmographyStatus !== "complete_to_audit_standard").length,
      canonicalUniqueMovies: movies.length,
      totalWikidataRawCandidates,
      totalMatchedAcrossSources: totalMatchedConfirmed,
      totalOnlyInWikidata: totalOnlyInWikidata,
      totalOnlyInCanonical: totalOnlyInCanonical,
      totalFuzzyAlternateCandidates,
      totalEligiblePending,
      totalUncertainEligibility,
    },
    cards: perCardSummaries,
  };

  writeFileSync(
    resolve(reportsDir, "source-reconciliation-report.json"),
    `${JSON.stringify(sourceReconciliationReport, null, 2)}\n`,
    "utf8"
  );

  writeFileSync(
    resolve(reportsDir, "pending-credits-report.json"),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        researchCutoff: RESEARCH_CUTOFF,
        totalPending: allPendingCandidates.length,
        note: "Discovered from Wikidata SPARQL; pending corroboration from independent sources before promotion to canonical movies.json/credits.json.",
        items: allPendingCandidates,
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(
    `Reconciled ${cards.length} cards: ${totalWikidataRawCandidates} raw Wikidata rows, ${totalMatchedConfirmed} matched canonical, ${totalFuzzyAlternateCandidates} fuzzy alternates, ${totalOnlyInWikidata} only-in-Wikidata pending, ${totalOnlyInCanonical} only-in-canonical.`
  );
}

main();
