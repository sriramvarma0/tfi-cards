import type {
  DuplicateResolution,
  FilmographyRecord,
  Movie,
} from "@tfi-cards/shared-types";

/**
 * Canonical title normalizer for deterministic movie deduplication.
 * Preserves sequel numbers (e.g. "baahubali 2" stays distinct from "baahubali").
 */
export function normalizeMovieTitle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['"`.,:;!?()[\]{}]/g, " ")
    .replace(/&/g, " and ")
    .replace(/[-_/]/g, " ")
    .replace(/\bpart\s+i\b/g, "part 1")
    .replace(/\bpart\s+ii\b/g, "part 2")
    .replace(/\bthe\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Conservative Telugu transliteration phonetic key used ONLY to surface
 * fuzzy duplicate candidates for manual review — never for auto-merging.
 */
export function transliterationSkeleton(raw: string): string {
  return normalizeMovieTitle(raw)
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

export interface DuplicateCandidate {
  key: string;
  releaseYear: number | null;
  matchType: "exact_normalized" | "transliteration_variant" | "same_title_different_year";
  movieIds: string[];
  titles: string[];
  requiresReview: true;
}

/**
 * Detects potential duplicate or ambiguous same-title movies without
 * automatically merging genuinely distinct releases.
 */
export function detectDuplicateCandidates(
  movies: readonly Pick<Movie, "movieId" | "title" | "releaseYear">[],
  knownResolutions: readonly DuplicateResolution[] = []
): DuplicateCandidate[] {
  const resolvedDistinct = new Set<string>();
  const resolvedMerged = new Set<string>();

  for (const res of knownResolutions) {
    const key = [...res.relatedMovieIds].sort().join("|");
    if (res.decision === "distinct_same_title") {
      resolvedDistinct.add(key);
    } else if (res.decision === "merged") {
      resolvedMerged.add(key);
    }
  }

  const bySkeletonYear = new Map<string, typeof movies[number][]>();
  const byExactTitle = new Map<string, typeof movies[number][]>();

  for (const movie of movies) {
    const exact = normalizeMovieTitle(movie.title);
    const exactList = byExactTitle.get(exact) ?? [];
    exactList.push(movie);
    byExactTitle.set(exact, exactList);

    const skelKey = `${transliterationSkeleton(movie.title)}::${movie.releaseYear}`;
    const skelList = bySkeletonYear.get(skelKey) ?? [];
    skelList.push(movie);
    bySkeletonYear.set(skelKey, skelList);
  }

  const candidates: DuplicateCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const [skelKey, group] of bySkeletonYear.entries()) {
    if (group.length < 2) continue;
    const ids = group.map((m) => m.movieId).sort();
    const pairKey = ids.join("|");
    if (resolvedDistinct.has(pairKey) || resolvedMerged.has(pairKey)) continue;
    if (seenKeys.has(pairKey)) continue;
    seenKeys.add(pairKey);

    const exactNames = new Set(group.map((m) => normalizeMovieTitle(m.title)));
    candidates.push({
      key: skelKey,
      releaseYear: group[0]!.releaseYear,
      matchType:
        exactNames.size === 1 ? "exact_normalized" : "transliteration_variant",
      movieIds: ids,
      titles: group.map((m) => m.title),
      requiresReview: true,
    });
  }

  for (const [exact, group] of byExactTitle.entries()) {
    if (group.length < 2) continue;
    const years = new Set(group.map((m) => m.releaseYear));
    if (years.size < 2) continue;
    const ids = group.map((m) => m.movieId).sort();
    const pairKey = ids.join("|");
    if (resolvedDistinct.has(pairKey) || seenKeys.has(pairKey)) continue;
    seenKeys.add(pairKey);

    candidates.push({
      key: `${exact}::multi-year`,
      releaseYear: null,
      matchType: "same_title_different_year",
      movieIds: ids,
      titles: group.map((m) => `${m.title} (${m.releaseYear})`),
      requiresReview: true,
    });
  }

  return candidates;
}

export interface FilmographyUnionEntry {
  unionKey: string;
  canonicalTitle: string;
  releaseYear: number | null;
  mappedMovieIds: string[];
  cardIds: string[];
  sourceRefs: string[];
  alternateTitles: string[];
}

/**
 * Combines all individual card filmographies into a deduplicated master union.
 * Two entries share a union slot when they have matching normalized title + year
 * OR already point to the same canonical movieId.
 */
export function unionFilmographies(
  filmographies: readonly FilmographyRecord[]
): FilmographyUnionEntry[] {
  const buckets = new Map<
    string,
    {
      canonicalTitle: string;
      releaseYear: number | null;
      mappedMovieIds: Set<string>;
      cardIds: Set<string>;
      sourceRefs: Set<string>;
      alternateTitles: Set<string>;
    }
  >();

  for (const record of filmographies) {
    for (const entry of record.entries) {
      if (entry.rejectionReason) continue;

      const key = entry.mappedMovieId
        ? `movie:${entry.mappedMovieId}`
        : `title:${normalizeMovieTitle(entry.title)}::${entry.releaseYear ?? "unknown"}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          canonicalTitle: entry.title,
          releaseYear: entry.releaseYear,
          mappedMovieIds: new Set(),
          cardIds: new Set(),
          sourceRefs: new Set(),
          alternateTitles: new Set(),
        };
        buckets.set(key, bucket);
      }

      if (entry.mappedMovieId) bucket.mappedMovieIds.add(entry.mappedMovieId);
      bucket.cardIds.add(record.cardId);
      for (const ref of entry.sourceRefs) bucket.sourceRefs.add(ref);
      for (const alt of entry.alternateTitles) bucket.alternateTitles.add(alt);
      if (entry.title !== bucket.canonicalTitle) {
        bucket.alternateTitles.add(entry.title);
      }
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unionKey, bucket]) => ({
      unionKey,
      canonicalTitle: bucket.canonicalTitle,
      releaseYear: bucket.releaseYear,
      mappedMovieIds: Array.from(bucket.mappedMovieIds).sort(),
      cardIds: Array.from(bucket.cardIds).sort(),
      sourceRefs: Array.from(bucket.sourceRefs).sort(),
      alternateTitles: Array.from(bucket.alternateTitles).sort(),
    }));
}
