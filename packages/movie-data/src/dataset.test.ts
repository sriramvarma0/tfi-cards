import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AuditLogEntrySchema,
  CardSchema,
  CLASSIC_52_CATEGORY_QUOTAS,
  CLASSIC_52_TOTAL_CARDS,
  CreditSchema,
  DuplicateResolutionSchema,
  FilmographyRecordSchema,
  MovieSchema,
  NON_QUALIFYING_PRODUCER_CREDIT_TYPES,
  ReconciliationReportSchema,
  RelationshipIndexSchema,
  type CardCategory,
} from "@tfi-cards/shared-types";
import { describe, expect, it } from "vitest";
import {
  AUDIT_LOG,
  buildAliasMap,
  CLASSIC_52_CARDS,
  CONNECTION_INDEX,
  CREDITS,
  DUPLICATE_RESOLUTIONS,
  getCardsForMovie,
  getMoviesForCard,
  getSharedMovies,
  indexByCardId,
  MOVIES,
  RELATIONSHIP_INDEX,
  resolveCardIdByAlias,
} from "./index";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");

describe("Classic 52 canonical dataset", () => {
  it("contains exactly 52 unique valid playable cards", () => {
    expect(CLASSIC_52_CARDS).toHaveLength(CLASSIC_52_TOTAL_CARDS);

    const seenIds = new Set<string>();
    for (const card of CLASSIC_52_CARDS) {
      expect(CardSchema.safeParse(card).success).toBe(true);
      expect(seenIds.has(card.cardId)).toBe(false);
      seenIds.add(card.cardId);
    }
  });

  it("matches the frozen category quotas (14, 10, 8, 4, 6, 5, 5)", () => {
    const counts: Record<CardCategory, number> = {
      hero: 0,
      heroine: 0,
      character_comedian: 0,
      villain: 0,
      director: 0,
      producer: 0,
      music_director: 0,
    };

    for (const card of CLASSIC_52_CARDS) {
      counts[card.category]++;
    }

    expect(counts).toEqual(CLASSIC_52_CATEGORY_QUOTAS);
  });

  it("has unique valid movie IDs, credit records, and no dangling foreign keys", () => {
    const cardsById = indexByCardId(CLASSIC_52_CARDS);
    const movieIds = new Set<string>();
    for (const movie of MOVIES) {
      expect(MovieSchema.safeParse(movie).success).toBe(true);
      expect(movieIds.has(movie.movieId)).toBe(false);
      expect(movie.sources.length).toBeGreaterThan(0);
      movieIds.add(movie.movieId);
    }

    const creditIds = new Set<string>();
    for (const credit of CREDITS) {
      expect(CreditSchema.safeParse(credit).success).toBe(true);
      expect(creditIds.has(credit.creditId)).toBe(false);
      expect(movieIds.has(credit.movieId)).toBe(true);
      if (credit.cardId !== null) {
        expect(cardsById.has(credit.cardId)).toBe(true);
      }
      creditIds.add(credit.creditId);
    }
  });

  it("resolves all confirmed credit names and aliases without ambiguity", () => {
    const aliasMap = buildAliasMap(CLASSIC_52_CARDS);

    for (const credit of CREDITS) {
      if (credit.verificationStatus !== "confirmed" || credit.cardId === null) {
        continue;
      }
      const resolved = resolveCardIdByAlias(aliasMap, credit.creditedName);
      expect(
        resolved,
        `Expected "${credit.creditedName}" (${credit.creditId}) to resolve to ${credit.cardId}`
      ).toBe(credit.cardId);
    }
  });

  it("resolves producer aliases to the single canonical production-house card", () => {
    const aliasMap = buildAliasMap(CLASSIC_52_CARDS);

    expect(resolveCardIdByAlias(aliasMap, "Dil Raju")).toBe(
      "sri-venkateswara-creations"
    );
    expect(resolveCardIdByAlias(aliasMap, "Suryadevara Naga Vamsi")).toBe(
      "sithara-entertainments"
    );
    expect(resolveCardIdByAlias(aliasMap, "Allu Aravind")).toBe("geetha-arts");
    expect(resolveCardIdByAlias(aliasMap, "Naveen Yerneni")).toBe(
      "mythri-movie-makers"
    );
    expect(resolveCardIdByAlias(aliasMap, "Y. Ravi Shankar")).toBe(
      "mythri-movie-makers"
    );
    expect(resolveCardIdByAlias(aliasMap, "C. Ashwini Dutt")).toBe(
      "vyjayanthi-movies"
    );
    expect(resolveCardIdByAlias(aliasMap, "Swapna Dutt")).toBe(
      "vyjayanthi-movies"
    );

    // Mythri's dual producer credits on Pushpa must deduplicate to a single link.
    const pushpaCards = getCardsForMovie(RELATIONSHIP_INDEX, "pushpa-the-rise-2021");
    expect(pushpaCards.filter((id) => id === "mythri-movie-makers")).toHaveLength(1);
  });

  it("keeps director, acting, producer, presenter/distributor, and music credits strictly separated", () => {
    expect(NON_QUALIFYING_PRODUCER_CREDIT_TYPES.has("presenter")).toBe(true);
    expect(NON_QUALIFYING_PRODUCER_CREDIT_TYPES.has("distributor")).toBe(true);
    expect(NON_QUALIFYING_PRODUCER_CREDIT_TYPES.has("producer_executive")).toBe(true);

    // Puri Jagannadh has an acting cameo in Godfather, NOT a director credit.
    const godfatherCards = getCardsForMovie(RELATIONSHIP_INDEX, "godfather-2022");
    expect(godfatherCards).not.toContain("puri-jagannadh");
    expect(godfatherCards).not.toContain("ram-charan"); // producer only in Godfather

    // Ram Charan produced Sye Raa, did not act in it.
    const syeRaaCards = getCardsForMovie(
      RELATIONSHIP_INDEX,
      "sye-raa-narasimha-reddy-2019"
    );
    expect(syeRaaCards).not.toContain("ram-charan");

    // Majili separates soundtrack (Gopi Sundar) from BGM (S. Thaman).
    const majiliMusic = CREDITS.filter(
      (c) => c.movieId === "majili-2019" && c.creditType.startsWith("music_")
    );
    expect(majiliMusic.find((c) => c.cardId === "gopi-sundar")?.creditType).toBe(
      "music_soundtrack"
    );
    expect(majiliMusic.find((c) => c.cardId === "s-thaman")?.creditType).toBe(
      "music_background_score"
    );

    // Partially verified / presenter credits must NEVER silently enter confirmed index.
    expect(
      getCardsForMovie(RELATIONSHIP_INDEX, "bhale-bhale-magadivoy-2015")
    ).not.toContain("geetha-arts");
    expect(
      getCardsForMovie(RELATIONSHIP_INDEX, "geetha-govindam-2018")
    ).not.toContain("geetha-arts");
    expect(
      getCardsForMovie(RELATIONSHIP_INDEX, "most-eligible-bachelor-2021")
    ).not.toContain("geetha-arts");
    expect(
      getCardsForMovie(RELATIONSHIP_INDEX, "guntur-kaaram-2024")
    ).not.toContain("sithara-entertainments");

    // Priority low-coverage cards now have corroborated multi-movie coverage.
    expect(getMoviesForCard(RELATIONSHIP_INDEX, "nagarjuna").length).toBeGreaterThanOrEqual(8);
    expect(getMoviesForCard(RELATIONSHIP_INDEX, "keerthy-suresh").length).toBeGreaterThanOrEqual(7);
    expect(getMoviesForCard(RELATIONSHIP_INDEX, "nayanthara").length).toBeGreaterThanOrEqual(9);
    expect(getMoviesForCard(RELATIONSHIP_INDEX, "sithara-entertainments").length).toBeGreaterThanOrEqual(8);
  });

  it("maintains symmetric, deduplicated card-to-movie and movie-to-card indexes", () => {
    expect(CONNECTION_INDEX).toBe(RELATIONSHIP_INDEX);
    expect(RelationshipIndexSchema.safeParse(RELATIONSHIP_INDEX).success).toBe(true);
    expect(RELATIONSHIP_INDEX.stats.cardsWithNoConnections).toEqual([]);

    for (const [cardId, movieIds] of Object.entries(RELATIONSHIP_INDEX.cardToMovies)) {
      expect(new Set(movieIds).size).toBe(movieIds.length);
      for (const movieId of movieIds) {
        expect(RELATIONSHIP_INDEX.movieToCards[movieId]).toContain(cardId);
      }
    }

    for (const [movieId, cardIds] of Object.entries(RELATIONSHIP_INDEX.movieToCards)) {
      expect(new Set(cardIds).size).toBe(cardIds.length);
      for (const cardId of cardIds) {
        expect(RELATIONSHIP_INDEX.cardToMovies[cardId]).toContain(movieId);
      }
    }

    for (const [cardA, neighbors] of Object.entries(RELATIONSHIP_INDEX.cardAdjacency)) {
      for (const [cardB, shared] of Object.entries(neighbors)) {
        expect(cardA).not.toBe(cardB);
        expect(new Set(shared).size).toBe(shared.length);
        expect(RELATIONSHIP_INDEX.cardAdjacency[cardB]?.[cardA]).toEqual(shared);
      }
    }
  });

  it("has valid filmography records for all 52 cards, duplicate resolutions, audit log, and reconciliation report", () => {
    const filmographyDir = resolve(dataDir, "filmographies");
    const files = readdirSync(filmographyDir).filter((f) => f.endsWith(".json"));
    expect(files).toHaveLength(52);

    const cardsById = indexByCardId(CLASSIC_52_CARDS);
    const moviesById = new Set(MOVIES.map((m) => m.movieId));

    for (const file of files) {
      const raw = JSON.parse(readFileSync(resolve(filmographyDir, file), "utf8"));
      const parsed = FilmographyRecordSchema.safeParse(raw);
      expect(parsed.success, `Invalid filmography file ${file}`).toBe(true);
      if (parsed.success) {
        expect(cardsById.has(parsed.data.cardId)).toBe(true);
        for (const entry of parsed.data.entries) {
          if (entry.mappedMovieId !== null) {
            expect(moviesById.has(entry.mappedMovieId)).toBe(true);
          }
        }
      }
    }

    for (const res of DUPLICATE_RESOLUTIONS) {
      expect(DuplicateResolutionSchema.safeParse(res).success).toBe(true);
    }

    for (const audit of AUDIT_LOG) {
      expect(AuditLogEntrySchema.safeParse(audit).success).toBe(true);
    }

    const reportRaw = JSON.parse(
      readFileSync(resolve(dataDir, "reports/reconciliation-report.json"), "utf8")
    );
    const reportParsed = ReconciliationReportSchema.safeParse(reportRaw);
    expect(reportParsed.success).toBe(true);
    if (reportParsed.success) {
      expect(reportParsed.data.cards).toHaveLength(52);
      expect(reportParsed.data.totals.totalUniqueMovies).toBe(MOVIES.length);
    }
  });

  it("returns accurate shared-movie lookups for representative multi-card Telugu films", () => {
    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "jr-ntr", "ram-charan")
    ).toContain("rrr-2022");

    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "allu-arjun", "mythri-movie-makers")
    ).toEqual(
      expect.arrayContaining(["pushpa-the-rise-2021", "pushpa-2-the-rule-2024"])
    );

    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "prabhas", "vyjayanthi-movies")
    ).toContain("kalki-2898-ad-2024");

    expect(
      getMoviesForCard(RELATIONSHIP_INDEX, "chiranjeevi")
    ).toContain("magadheera-2009");

    // Puri Jagannadh is officially credited as both director and producer of Idiot (2002);
    // the director credit (not producer) qualifies for the director card.
    const idiotPuriCredits = CREDITS.filter(
      (c) => c.movieId === "idiot-2002" && c.cardId === "puri-jagannadh"
    );
    expect(idiotPuriCredits.some((c) => c.creditType === "director")).toBe(true);
    expect(
      idiotPuriCredits.some((c) => c.creditType === "producer_individual")
    ).toBe(true);
    expect(getCardsForMovie(RELATIONSHIP_INDEX, "idiot-2002")).toContain(
      "puri-jagannadh"
    );
    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "ravi-teja", "puri-jagannadh")
    ).toContain("idiot-2002");

    // Siva / Shiva (1989) resolves to one canonical movieId `shiva-1989`.
    const shivaMatches = MOVIES.filter(
      (m) =>
        m.releaseYear === 1989 &&
        (m.title === "Shiva" || m.title === "Siva")
    );
    expect(shivaMatches).toHaveLength(1);
    expect(shivaMatches[0]?.movieId).toBe("shiva-1989");
    expect(shivaMatches[0]?.alternateTitles).toContain("Siva");

    // M5 credit-policy regressions:
    // Radhe Shyam (2022) — S. Thaman is Telugu background_score only (songs by Justin Prabhakaran).
    const radheShyamThaman = CREDITS.find(
      (c) => c.movieId === "radhe-shyam-2022" && c.cardId === "s-thaman"
    );
    expect(radheShyamThaman?.creditType).toBe("music_background_score");

    // Presenter credits on Gangotri (2003) and Thandel (2025) must NOT enter confirmed producer graph.
    expect(getCardsForMovie(RELATIONSHIP_INDEX, "gangotri-2003")).not.toContain(
      "geetha-arts"
    );
    expect(getCardsForMovie(RELATIONSHIP_INDEX, "thandel-2025")).not.toContain(
      "geetha-arts"
    );

    // Corroborated director credits added on existing catalog films.
    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "ravi-teja", "anil-ravipudi")
    ).toContain("raja-the-great-2017");
    expect(
      getSharedMovies(RELATIONSHIP_INDEX, "allu-arjun", "trivikram-srinivas")
    ).toContain("julayi-2012");
  });
});
