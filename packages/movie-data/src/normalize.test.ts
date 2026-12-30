import type { FilmographyRecord } from "@tfi-cards/shared-types";
import { describe, expect, it } from "vitest";
import {
  detectDuplicateCandidates,
  normalizeMovieTitle,
  transliterationSkeleton,
  unionFilmographies,
} from "./normalize";

describe("movie title normalization & deduplication", () => {
  it("normalizes punctuation, case, leading/inline articles, and part numerals", () => {
    expect(normalizeMovieTitle("Baahubali: The Beginning")).toBe(
      "baahubali beginning"
    );
    expect(normalizeMovieTitle("Pushpa - Part I")).toBe("pushpa part 1");
    expect(normalizeMovieTitle("Pushpa: Part II")).toBe("pushpa part 2");
    expect(normalizeMovieTitle("F2: Fun & Frustration")).toBe(
      "f2 fun and frustration"
    );

    // Sequel numbers must remain distinct.
    expect(normalizeMovieTitle("Baahubali 2")).not.toBe(
      normalizeMovieTitle("Baahubali")
    );
  });

  it("produces matching transliteration skeletons for spelling variants", () => {
    expect(transliterationSkeleton("Baahubali")).toBe(
      transliterationSkeleton("Bahubali")
    );
    expect(transliterationSkeleton("Ashwini")).toBe(
      transliterationSkeleton("Aswini")
    );
  });

  it("flags duplicate candidates and same-title multi-year releases for review", () => {
    const candidates = detectDuplicateCandidates([
      { movieId: "bahubali-2015", title: "Bahubali", releaseYear: 2015 },
      { movieId: "baahubali-2015", title: "Baahubali", releaseYear: 2015 },
      { movieId: "arya-2004", title: "Arya", releaseYear: 2004 },
      { movieId: "arya-2025", title: "Arya", releaseYear: 2025 },
    ]);

    expect(candidates.some((c) => c.matchType === "transliteration_variant")).toBe(
      true
    );
    expect(candidates.some((c) => c.matchType === "same_title_different_year")).toBe(
      true
    );
    expect(candidates.every((c) => c.requiresReview)).toBe(true);
  });

  it("unions overlapping filmographies without duplicating canonical movies", () => {
    const makeRecord = (
      cardId: string,
      title: string,
      mappedMovieId: string | null,
      year: number,
      rejectionReason?: string
    ): FilmographyRecord => ({
      cardId,
      displayName: cardId,
      category: "hero",
      researchCutoff: "2026-12-30",
      filmographyStatus: "partially_verified",
      wikidataQid: null,
      reconciliation: {
        sources: [],
        uniqueCandidates: 1,
        verifiedMovies: mappedMovieId ? 1 : 0,
        pendingVerification: 0,
        rejectedEntries: rejectionReason ? 1 : 0,
        missingAfterReconciliation: null,
      },
      entries: [
        {
          candidateId: `${cardId}:1`,
          title,
          alternateTitles: [],
          releaseYear: year,
          language: "Telugu",
          creditType: "acting_lead",
          verificationStatus: "confirmed",
          mappedMovieId,
          sourceRefs: ["https://example.com"],
          ...(rejectionReason ? { rejectionReason } : {}),
        },
      ],
    });

    const union = unionFilmographies([
      makeRecord("allu-arjun", "Pushpa: The Rise", "pushpa-the-rise-2021", 2021),
      makeRecord("rashmika-mandanna", "Pushpa: The Rise", "pushpa-the-rise-2021", 2021),
      makeRecord("allu-arjun", "Unreleased Rumour", null, 2027, "Not released"),
      makeRecord("nani", "Hi Nanna", null, 2023),
      makeRecord("sreeleela", "hi nanna!", null, 2023),
    ]);

    expect(union).toHaveLength(2);
    const pushpa = union.find((u) => u.unionKey === "movie:pushpa-the-rise-2021");
    expect(pushpa?.cardIds).toEqual(["allu-arjun", "rashmika-mandanna"]);

    const hiNanna = union.find((u) => u.unionKey === "title:hi nanna::2023");
    expect(hiNanna?.cardIds).toEqual(["nani", "sreeleela"]);
  });
});
