import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Merges confirmed same-year transliteration/spelling duplicates and explicit
 * subtitle variants in movies.json & credits.json so shared movies never split
 * credits across duplicate movieIds (e.g., badrinath-2011 vs badrinaath-2011,
 * baahubali-2-the-conclusion-2017 vs baahubali-the-conclusion-2017).
 *
 * Always preserves:
 *   - Curated HEAD movie IDs (if any member of a merge group exists in HEAD)
 *   - All distinct (cardId, creditType) credits (curated/confirmed preferred)
 *   - Non-ASCII Telugu-script placeholder slugs (film-YYYY) untouched
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..", "..", "..");
const dataDir = resolve(__dirname, "..", "data");
const moviesPath = resolve(dataDir, "movies.json");
const creditsPath = resolve(dataDir, "credits.json");

// Explicit verified merges: aliasId -> canonicalId
const EXPLICIT_MERGES = {
  "dada-2026": "dada-2026-2",
  "baahubali-the-beginning-2017": "baahubali-the-beginning-2015",
  "baahubali-the-conclusion-2017": "baahubali-2-the-conclusion-2017",
  "akhanda-2-2025": "akhanda-2-thaandavam-2025",
  "balu-2005": "balu-abcdefg-2005",
  "boss-i-love-you-2006": "boss-2006",
  "anaamika-nee-enge-en-anbe-2014": "anamika-2014",
  "abhinetri-devi-tutak-tutak-tutiya-2016": "abhinetri-2016",
};

function getCuratedMovieIds() {
  try {
    const raw = execFileSync(
      "git",
      ["show", "HEAD:packages/movie-data/data/movies.json"],
      { cwd: repoRoot, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }
    );
    const list = JSON.parse(raw);
    return new Set(list.map((m) => m.movieId));
  } catch {
    return new Set();
  }
}

function phoneticKey(title) {
  return String(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(the|a|an|and|of|in|on|at)\b/g, " ")
    .replace(/[^a-z0-9]/g, "")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/uu/g, "u")
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/dh/g, "d")
    .replace(/th/g, "t")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/jh/g, "j")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/z/g, "s")
    .replace(/(.)\1+/g, "$1");
}

function statusRank(status) {
  if (status === "confirmed") return 3;
  if (status === "partially_verified") return 2;
  return 1;
}

const curatedIds = getCuratedMovieIds();
const movies = JSON.parse(readFileSync(moviesPath, "utf8"));
const credits = JSON.parse(readFileSync(creditsPath, "utf8"));

const moviesById = new Map(movies.map((m) => [m.movieId, m]));
const creditCountByMovie = new Map();
for (const c of credits) {
  creditCountByMovie.set(c.movieId, (creditCountByMovie.get(c.movieId) ?? 0) + 1);
}

// Build redirect map: oldMovieId -> canonicalMovieId
const redirect = new Map();

for (const [aliasId, canonicalId] of Object.entries(EXPLICIT_MERGES)) {
  if (moviesById.has(aliasId) && moviesById.has(canonicalId) && aliasId !== canonicalId) {
    redirect.set(aliasId, canonicalId);
  }
}

// Group remaining non-placeholder movies by (releaseYear, phoneticKey)
const groups = new Map();
for (const m of movies) {
  if (/^film-\d{4}/.test(m.movieId)) continue;
  const effectiveId = redirect.get(m.movieId) ?? m.movieId;
  if (effectiveId !== m.movieId) continue;
  const pk = phoneticKey(m.title);
  if (!pk) continue;
  const k = `${m.releaseYear}|${pk}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(m);
}

for (const group of groups.values()) {
  if (group.length < 2) continue;
  // Pick canonical winner: curated HEAD first, then highest credit count, then clean ASCII title, then shorter movieId
  group.sort((a, b) => {
    const ca = curatedIds.has(a.movieId) ? 1 : 0;
    const cb = curatedIds.has(b.movieId) ? 1 : 0;
    if (ca !== cb) return cb - ca;
    const na = creditCountByMovie.get(a.movieId) ?? 0;
    const nb = creditCountByMovie.get(b.movieId) ?? 0;
    if (na !== nb) return nb - na;
    const asciiA = /^[\x20-\x7E]+$/.test(a.title) ? 1 : 0;
    const asciiB = /^[\x20-\x7E]+$/.test(b.title) ? 1 : 0;
    if (asciiA !== asciiB) return asciiB - asciiA;
    return a.movieId.length - b.movieId.length || a.movieId.localeCompare(b.movieId);
  });
  const winner = group[0];
  for (let i = 1; i < group.length; i++) {
    redirect.set(group[i].movieId, winner.movieId);
  }
}

// Resolve transitive chains just in case
function resolveTarget(id) {
  let cur = id;
  const seen = new Set([cur]);
  while (redirect.has(cur)) {
    const next = redirect.get(cur);
    if (seen.has(next)) break;
    seen.add(next);
    cur = next;
  }
  return cur;
}

// Merge movies
const mergedMovies = new Map();
for (const m of movies) {
  const targetId = resolveTarget(m.movieId);
  if (!mergedMovies.has(targetId)) {
    const base = moviesById.get(targetId);
    mergedMovies.set(targetId, {
      ...base,
      alternateTitles: [...(base.alternateTitles ?? [])],
      sources: [...(base.sources ?? [])],
    });
  }
  if (m.movieId === targetId) continue;

  const target = mergedMovies.get(targetId);
  const altSet = new Set(target.alternateTitles.map((t) => t.toLowerCase()));
  const targetTitleLower = target.title.toLowerCase();
  for (const candidate of [m.title, ...(m.alternateTitles ?? [])]) {
    const trimmed = String(candidate ?? "").trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower !== targetTitleLower && !altSet.has(lower)) {
      target.alternateTitles.push(trimmed);
      altSet.add(lower);
    }
  }
  if (statusRank(m.verificationStatus) > statusRank(target.verificationStatus)) {
    target.verificationStatus = m.verificationStatus;
  }
  const sourceUrls = new Set(target.sources.map((s) => s.url));
  for (const src of m.sources ?? []) {
    if (!sourceUrls.has(src.url)) {
      target.sources.push(src);
      sourceUrls.add(src.url);
    }
  }
}

// Clean up empty alternateTitles arrays
const finalMovies = [...mergedMovies.values()]
  .map((m) => {
    const copy = { ...m };
    if (!copy.alternateTitles || copy.alternateTitles.length === 0) {
      delete copy.alternateTitles;
    }
    return copy;
  })
  .sort((a, b) => a.movieId.localeCompare(b.movieId));

// Merge credits cleanly, deduplicating by (movieId, cardId|creditedName, creditType)
const creditMap = new Map();
for (const c of credits) {
  const newMovieId = resolveTarget(c.movieId);
  const identityKey = c.cardId ?? `null:${String(c.creditedName ?? "").toLowerCase()}`;
  const key = `${newMovieId}|${identityKey}|${c.creditType}`;
  if (!creditMap.has(key)) {
    const copy = { ...c, movieId: newMovieId };
    delete copy.sources;
    creditMap.set(key, copy);
    continue;
  }
  const existing = creditMap.get(key);
  // Keep higher verification status; preserve partially_verified if curated hold existed
  const existingCuratedHold = existing.verificationStatus === "partially_verified" && c.verificationStatus !== "partially_verified";
  if (!existingCuratedHold) {
    if (statusRank(c.verificationStatus) > statusRank(existing.verificationStatus)) {
      existing.verificationStatus = c.verificationStatus;
    }
  }
  if (!existing.sourceRef && c.sourceRef) {
    existing.sourceRef = c.sourceRef;
  }
}

const finalCredits = [...creditMap.values()].sort(
  (a, b) =>
    a.movieId.localeCompare(b.movieId) ||
    (a.cardId ?? "").localeCompare(b.cardId ?? "") ||
    (a.creditedName ?? "").localeCompare(b.creditedName ?? "") ||
    a.creditType.localeCompare(b.creditType)
);

writeFileSync(moviesPath, JSON.stringify(finalMovies, null, 2) + "\n", "utf8");
writeFileSync(creditsPath, JSON.stringify(finalCredits, null, 2) + "\n", "utf8");

// Also update mappedMovieId references across all 52 per-card filmography files
// (handles both newly merged redirects AND any prior stale alias IDs via phonetic lookup).
const finalMoviesById = new Map(finalMovies.map((m) => [m.movieId, m]));
const finalMoviesByPhonetic = new Map();
for (const m of finalMovies) {
  if (/^film-\d{4}/.test(m.movieId)) continue;
  for (const title of [m.title, ...(m.alternateTitles ?? [])]) {
    const pk = phoneticKey(title);
    if (!pk) continue;
    const k = `${m.releaseYear}|${pk}`;
    if (!finalMoviesByPhonetic.has(k)) finalMoviesByPhonetic.set(k, m.movieId);
  }
}

const filmographyDir = resolve(dataDir, "filmographies");
let updatedFilmographyFiles = 0;
let updatedFilmographyEntries = 0;
for (const file of readdirSync(filmographyDir)) {
  if (!file.endsWith(".json")) continue;
  const fullPath = resolve(filmographyDir, file);
  const doc = JSON.parse(readFileSync(fullPath, "utf8"));
  if (!Array.isArray(doc.entries)) continue;
  let changed = false;
  const seenKeys = new Set();
  const nextEntries = [];
  for (const entry of doc.entries) {
    let targetId = entry.mappedMovieId ? resolveTarget(entry.mappedMovieId) : null;
    if (targetId && !finalMoviesById.has(targetId)) {
      if (EXPLICIT_MERGES[targetId] && finalMoviesById.has(EXPLICIT_MERGES[targetId])) {
        targetId = EXPLICIT_MERGES[targetId];
      } else {
        const pk = phoneticKey(entry.title);
        const byPhonetic = finalMoviesByPhonetic.get(`${entry.releaseYear}|${pk}`);
        if (byPhonetic) targetId = byPhonetic;
      }
    }
    if (targetId && targetId !== entry.mappedMovieId) {
      entry.mappedMovieId = targetId;
      changed = true;
      updatedFilmographyEntries++;
    }
    const dedupeKey = `${entry.mappedMovieId ?? entry.title}|${entry.creditType}`;
    if (seenKeys.has(dedupeKey)) {
      changed = true;
      continue;
    }
    seenKeys.add(dedupeKey);
    nextEntries.push(entry);
  }
  if (changed) {
    doc.entries = nextEntries;
    if (doc.reconciliation) {
      const verifiedSet = new Set(
        nextEntries.filter((e) => e.mappedMovieId && e.verificationStatus === "confirmed").map((e) => e.mappedMovieId)
      );
      doc.reconciliation.verifiedMovies = verifiedSet.size;
      doc.reconciliation.uniqueCandidates = nextEntries.length;
    }
    writeFileSync(fullPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
    updatedFilmographyFiles++;
  }
}

console.log(
  `Merged ${redirect.size} duplicate movie records: ${movies.length} -> ${finalMovies.length} movies, ${credits.length} -> ${finalCredits.length} credits. Updated ${updatedFilmographyEntries} entries across ${updatedFilmographyFiles} filmography files.`
);
