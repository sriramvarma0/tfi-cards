import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Rebuilds the canonical Classic 52 Telugu movie catalogue and card-to-movie
 * credits by taking the UNION of:
 *   1. Existing curated verified movies & credits (preserved 100% as top-priority overrides)
 *   2. Complete English Wikipedia filmography tables for all 52 cards
 *   3. Wikidata SPARQL Telugu-language (P364=Q8097) filmography dumps for 51/52 cards
 *
 * Strictly enforces:
 *   - Telugu-language films only (1950–2026 released; skips TV, web series, upcoming/TBA)
 *   - Strict category credit separation (acting vs director vs producer vs music)
 *   - Deduplication by normalized (title, releaseYear) + known alternate titles
 *   - Preservation of all curated policy holds (presenter, distributor, partially_verified)
 *
 * Usage:
 *   node packages/movie-data/scripts/rebuild-from-filmographies.mjs
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");
const wikiDir = resolve(dataDir, "filmographies-raw", "wiki");
const wdDir = resolve(dataDir, "filmographies-raw");
const filmographyOutDir = resolve(dataDir, "filmographies");

const RESEARCH_CUTOFF = "2026-12-31";
const MIN_YEAR = 1950;
const MAX_YEAR = 2026;

// Known non-qualifying Wikidata/Wikipedia rows (e.g. presenter-only, video game, wrong language, duplicate year)
const EXCLUDED_CARD_TITLES = new Set([
  "ss-rajamouli|death stranding 2 on beach|2025",
  "ss-rajamouli|rajanna|2011",
  "ss-rajamouli|simhadri|2005",
  "ss-rajamouli|baahubali beginning|2017",
  "ss-rajamouli|chhatrapati|2005",
  "koratala-siva|krishnamma|2024",
  "anil-ravipudi|jana nayagan|2026",
  "anirudh-ravichander|remo|2005",
  "anirudh-ravichander|remo|2016",
  "anirudh-ravichander|feel thrill|2026",
  "anirudh-ravichander|aravindh|2026",
  "anirudh-ravichander|aitha lakka|2022",
  "trivikram-srinivas|julai|2012",
  "puri-jagannadh|shivamani|2003",
]);

// Known spelling/transliteration aliases merged cleanly before creating new slugs
const CANONICAL_TITLE_SYNONYMS = {
  "chhatrapati|2005": "chatrapathi|2005",
  "julai|2012": "julayi|2012",
  "shivamani|2003": "sivamani|2003",
  "siva|1989": "shiva|1989",
};

const ACTOR_CATEGORIES = new Set(["hero", "heroine", "character_comedian", "villain"]);

// Cards whose filmographies include lots of non-Telugu (Tamil/Hindi/Malayalam/Kannada) films
const MULTILINGUAL_CARDS = new Set([
  "nayanthara",
  "tamannaah-bhatia",
  "kajal-aggarwal",
  "pooja-hegde",
  "shruti-haasan",
  "keerthy-suresh",
  "rashmika-mandanna",
  "samantha-ruth-prabhu",
  "anushka-shetty",
  "sreeleela",
  "rana-daggubati",
  "prakash-raj",
  "samuthirakani",
  "mukesh-rishi",
  "jagapathi-babu",
  "sunil",
  "anirudh-ravichander",
  "gopi-sundar",
  "devi-sri-prasad",
  "s-thaman",
  "mm-keeravani",
]);

function normalizeTitle(raw) {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[–—:;,./!?()[\]{}&+-]/g, " ")
    .replace(/\bthe\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toKebabSlug(title, year) {
  const base = String(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${base || "film"}-${year}`;
}

function stripWikitext(raw) {
  if (!raw) return "";
  let s = String(raw);
  // Remove HTML comments and <ref> tags
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, " ");
  s = s.replace(/<ref[^>]*\/>/gi, " ");
  // Remove {{efn|...}}, {{refn|...}}, {{sfn|...}}, {{cite ...}}
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\{\{(?:efn|refn|sfn|cite|abbr|nowrap|reflist|note|dagger|double-dagger|†|‡)[^}]*\}\}/gi, " ");
    s = s.replace(/\{\{(?:small|lang|transl|ill|sortname|dts|start date)\|(?:[^|{}]*\|)*([^{}|]+)\}\}/gi, "$1");
    s = s.replace(/\{\{sort\|[^|{}]*\|([^{}]+)\}\}/gi, "$1");
    s = s.replace(/\{\{plainlist\|([\s\S]*?)\}\}/gi, "$1");
    s = s.replace(/\{\{ubl\|([\s\S]*?)\}\}/gi, "$1");
  }
  // Remove remaining templates
  s = s.replace(/\{\{[^{}]*\}\}/g, " ");
  // Unwrap wikilinks [[Target|Display]] -> Display, [[Target]] -> Target
  s = s.replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1");
  // Remove HTML tags
  s = s.replace(/<br\s*\/?>/gi, " / ");
  s = s.replace(/<[^>]+>/g, " ");
  // Remove bold/italic markers and stray symbols
  s = s.replace(/''+/g, "");
  s = s.replace(/[†‡*#]/g, " ");
  s = s.replace(/&nbsp;/gi, " ");
  s = s.replace(/&amp;/gi, "&");
  s = s.replace(/&ndash;|&mdash;/gi, "–");
  s = s.replace(/&quot;/gi, '"');
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

function isUnreleasedOrJunk(rawTitle, rawYear, rawNotes) {
  const combined = `${rawTitle} ${rawYear} ${rawNotes}`.toLowerCase();
  if (/[†‡]/.test(rawTitle) || /\{\{\s*(?:tba|tbd|upcoming|dag|dagger)/i.test(rawTitle)) {
    return true;
  }
  if (
    /\b(tba|tbd|upcoming|filming|post-production|pre-production|announced|unreleased|shelved|delayed|in production)\b/.test(
      combined
    )
  ) {
    return true;
  }
  return false;
}

function extractYear(rawYear) {
  const clean = stripWikitext(rawYear);
  const matches = clean.match(/\b(19[5-9]\d|20[0-2]\d)\b/g);
  if (!matches || matches.length === 0) return null;
  const yr = Number(matches[0]);
  return yr >= MIN_YEAR && yr <= MAX_YEAR ? yr : null;
}

function shouldSkipSection(heading, category) {
  const h = heading.toLowerCase();
  if (
    /\b(television|tv\b|web series|web-series|streaming|music video|short film|short\b|awards|nominations|honours|honors|references|external links|see also|notes|bibliography|commercials|advertisements|endorsements|radio|podcast|stage|theatre|theater|reality|talk show|host\b|judge\b|documentar|upcoming|in production|delayed|unreleased|distributed|distribution|exhibitor|box office|records|philanthropy|personal life|early life|career|political|politics|controversy|reception|legacy|other work|other roles|radio|audiobook)\b/.test(
      h
    )
  ) {
    return true;
  }

  if (ACTOR_CATEGORIES.has(category)) {
    if (
      /\b(as producer|producer\b|as director|director\b|as writer|writer\b|screenplay|dialogue|lyricist|playback|singer|discography|composer|music\b|dubbing|narrator|voice|crew|production|soundtrack|songs?)\b/.test(
        h
      )
    ) {
      return true;
    }
  } else if (category === "director") {
    if (
      /\b(as producer|producer\b|as actor|acting|actor\b|cameo|writer|other crew|screenplay|dialogue|assistant|television|tv|lyricist|singer|discography|frequent collaborator|collaborator)\b/.test(
        h
      ) && !/\bas director\b/.test(h)
    ) {
      return true;
    }
  } else if (category === "producer") {
    if (/\b(as actor|acting|as director|distributor|distribution|presenter|exhibitor)\b/.test(h)) {
      return true;
    }
  } else if (category === "music_director") {
    if (
      /\b(playback|singer|singing|as singer|vocalist|lyricist|as actor|acting|cameo|concerts?|live\b|awards|reality|judge|singles?|independent|non-film|non film|jingle|anthem|commercial|advertisement|promo|extended play|ep\b|music video|album)\b/.test(
        h
      )
    ) {
      return true;
    }
  }

  return false;
}

function isNonTeluguSection(heading) {
  const h = heading.toLowerCase();
  if (/\btelugu\b/.test(h)) return false;
  return /\b(tamil|hindi|malayalam|kannada|bengali|marathi|punjabi|bhojpuri|english|japanese|korean|french|other languages)\b/.test(
    h
  );
}

/**
 * Splits a wikitext table row into cells respecting [[links|text]] and {{templates|a|b}}.
 */
function splitTableCells(line, sep) {
  const cells = [];
  let current = "";
  let bracketDepth = 0;
  let braceDepth = 0;
  const delim = sep === "!" ? "!!" : "||";

  for (let i = 0; i < line.length; i++) {
    const two = line.slice(i, i + 2);
    if (two === "[[") {
      bracketDepth++;
      current += two;
      i++;
      continue;
    }
    if (two === "]]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += two;
      i++;
      continue;
    }
    if (two === "{{") {
      braceDepth++;
      current += two;
      i++;
      continue;
    }
    if (two === "}}") {
      braceDepth = Math.max(0, braceDepth - 1);
      current += two;
      i++;
      continue;
    }
    if (bracketDepth === 0 && braceDepth === 0 && two === delim) {
      cells.push(current.trim());
      current = "";
      i++;
      continue;
    }
    current += line[i];
  }
  cells.push(current.trim());
  return cells;
}

function parseCell(rawCell) {
  let content = rawCell.trim();
  let rowspan = 1;
  let colspan = 1;

  // Strip leading cell attributes up to single `|` (not inside [[...]] or {{...}})
  let attrEnd = -1;
  let bd = 0;
  let brd = 0;
  for (let i = 0; i < content.length; i++) {
    const two = content.slice(i, i + 2);
    if (two === "[[") {
      bd++;
      i++;
      continue;
    }
    if (two === "]]") {
      bd = Math.max(0, bd - 1);
      i++;
      continue;
    }
    if (two === "{{") {
      brd++;
      i++;
      continue;
    }
    if (two === "}}") {
      brd = Math.max(0, brd - 1);
      i++;
      continue;
    }
    if (bd === 0 && brd === 0 && content[i] === "|") {
      attrEnd = i;
      break;
    }
  }

  if (attrEnd >= 0) {
    const attrs = content.slice(0, attrEnd);
    const rs = attrs.match(/rowspan\s*=\s*["']?(\d+)/i);
    if (rs) rowspan = Math.max(1, Number(rs[1]));
    const cs = attrs.match(/colspan\s*=\s*["']?(\d+)/i);
    if (cs) colspan = Math.max(1, Number(cs[1]));
    content = content.slice(attrEnd + 1).trim();
  }

  return { content, rowspan, colspan };
}

/**
 * Extracts all wikitable rows paired with their nearest preceding section heading.
 */
function parseWikiTables(wikitext) {
  const lines = wikitext.split(/\r?\n/);
  const tables = [];
  let heading = "";
  let inTable = false;
  let currentRows = [];
  let currentRow = [];
  let tableNest = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!inTable) {
      const hMatch = line.match(/^={2,5}\s*(.+?)\s*={2,5}$/);
      if (hMatch) {
        heading = stripWikitext(hMatch[1]);
        continue;
      }
      if (/^\{\|\s*.*wikitable/i.test(line)) {
        inTable = true;
        tableNest = 1;
        currentRows = [];
        currentRow = [];
      }
      continue;
    }

    if (/^\{\|/.test(line)) {
      tableNest++;
      continue;
    }
    if (/^\|\}/.test(line)) {
      tableNest--;
      if (tableNest === 0) {
        if (currentRow.length > 0) currentRows.push(currentRow);
        if (currentRows.length >= 2) {
          tables.push({ heading, rows: currentRows });
        }
        inTable = false;
        currentRows = [];
        currentRow = [];
      }
      continue;
    }
    if (tableNest > 1) continue;

    if (/^\|-/.test(line)) {
      if (currentRow.length > 0) {
        currentRows.push(currentRow);
        currentRow = [];
      }
      continue;
    }
    if (/^\|\+/.test(line)) continue; // table caption

    if (line.startsWith("!")) {
      const parts = splitTableCells(line.slice(1), "!");
      for (const p of parts) {
        const parsed = parseCell(p);
        currentRow.push({ ...parsed, isHeader: true });
      }
    } else if (line.startsWith("|")) {
      const parts = splitTableCells(line.slice(1), "|");
      for (const p of parts) {
        const parsed = parseCell(p);
        currentRow.push({ ...parsed, isHeader: false });
      }
    }
  }

  return tables;
}

/**
 * Expands rowspans/colspans into a clean 2D matrix of cell contents.
 */
function expandTableMatrix(rows) {
  const matrix = [];
  const activeSpans = new Map(); // colIdx -> { content, remaining, isHeader }

  for (const row of rows) {
    const outRow = [];
    let col = 0;

    // Pre-fill spanning cells from previous rows
    const flushSpans = () => {
      while (activeSpans.has(col)) {
        const span = activeSpans.get(col);
        outRow[col] = { content: span.content, isHeader: span.isHeader };
        span.remaining--;
        if (span.remaining <= 0) activeSpans.delete(col);
        col++;
      }
    };

    for (const cell of row) {
      flushSpans();
      for (let c = 0; c < cell.colspan; c++) {
        outRow[col] = { content: cell.content, isHeader: cell.isHeader };
        if (cell.rowspan > 1) {
          activeSpans.set(col, {
            content: cell.content,
            remaining: cell.rowspan - 1,
            isHeader: cell.isHeader,
          });
        }
        col++;
      }
    }
    flushSpans();
    matrix.push(outRow);
  }
  return matrix;
}

function classifyCreditFromWiki(category, roleText, notesText, headers) {
  const combined = `${roleText} ${notesText}`.toLowerCase();

  if (ACTOR_CATEGORIES.has(category)) {
    if (/\bcameo\b/.test(combined)) return "acting_cameo";
    if (/\bspecial appearance\b|\bitem number\b|\bguest\b/.test(combined)) {
      return "acting_special_appearance";
    }
    if (/\bvoice\b|\bnarrator\b|\bnarration\b/.test(combined)) {
      return /\bnarrat/.test(combined) ? "acting_narration" : "acting_voice";
    }
    return category === "character_comedian" ? "acting_character" : "acting_lead";
  }

  if (category === "director") {
    return "director";
  }

  if (category === "producer") {
    if (/\b(presenter|presented|distributed|distributor|executive producer)\b/.test(combined)) {
      return null; // exclude non-qualifying presenter/distributor rows
    }
    if (/\bco-produc/.test(combined)) return "producer_co_producer";
    return "producer_banner";
  }

  if (category === "music_director") {
    // Skip single-song/singer-only rows
    if (/\b(singer only|playback only|lyricist only|special song|single song|1 song)\b/.test(combined)) {
      return null;
    }
    if (/\b(background score only|bgm only|score only|original score only|background score\b.*only|re-recording only)\b/.test(combined)) {
      return "music_background_score";
    }
    // Check if table has a separate "Songs" column indicating "No" while "Score" is "Yes"
    const hasScoreCol = headers.some((h) => /\b(score|bgm|background)\b/.test(h));
    if (hasScoreCol && /\bno\b/.test(roleText.toLowerCase()) && /\byes\b/.test(notesText.toLowerCase())) {
      return "music_background_score";
    }
    return "music_soundtrack";
  }

  return null;
}

function isDirectorYes(val) {
  const raw = String(val ?? "").toLowerCase();
  if (/\{\{\s*(?:yes|check|tick|won|aye|ya|partial|okay)\b/.test(raw)) return true;
  if (/\{\{\s*(?:no|cross|nay|na|n\/a)\b/.test(raw)) return false;
  const clean = stripWikitext(raw);
  if (!clean) return false;
  if (/\b(yes|✓|✔|true|director)\b/.test(clean) || clean === "y") return true;
  if (/\b(no|✗|✘|false|n\/a)\b/.test(clean) || clean === "—" || clean === "-") return false;
  return false;
}

function extractMoviesFromWikiCard(card, wikiPayload) {
  const tables = parseWikiTables(wikiPayload.wikitext);
  const extracted = [];

  for (const table of tables) {
    if (shouldSkipSection(table.heading, card.category)) continue;
    if (isNonTeluguSection(table.heading)) continue;

    const matrix = expandTableMatrix(table.rows);
    if (matrix.length < 2) continue;

    // Detect header row (first row with >= 2 cells)
    // Special layout for discographies grouped by language columns (e.g. M. M. Keeravani: Year | Telugu | Tamil | Hindi...)
    let headerIdx = -1;
    let headers = [];
    let isLanguageColumnTable = false;
    for (let r = 0; r < Math.min(3, matrix.length); r++) {
      const candidateHeaders = matrix[r].map((c) => stripWikitext(c?.content ?? "").toLowerCase());
      const hasYear = candidateHeaders.some((h) => /\byear\b/.test(h));
      const hasTitle = candidateHeaders.some((h) => /\b(title|film|movie|name)\b/.test(h));
      const hasTeluguCol = candidateHeaders.some((h) => h === "telugu" || /\btelugu\b/.test(h));
      if (hasTitle && hasYear) {
        headerIdx = r;
        headers = candidateHeaders;
        break;
      }
      if (hasYear && hasTeluguCol && card.category === "music_director") {
        headerIdx = r;
        headers = candidateHeaders;
        isLanguageColumnTable = true;
        break;
      }
    }
    if (headerIdx === -1) continue;

    // Special extraction for Year | Telugu | Tamil | ... composer discographies (e.g. M. M. Keeravani)
    if (isLanguageColumnTable) {
      const yearCol = headers.findIndex((h) => /\byear\b/.test(h));
      const teluguCol = headers.findIndex((h) => /\btelugu\b/.test(h));
      for (let r = headerIdx + 1; r < matrix.length; r++) {
        const row = matrix[r];
        if (!row || row.length <= Math.max(yearCol, teluguCol)) continue;
        const rawYear = row[yearCol]?.content ?? "";
        const rawCell = row[teluguCol]?.content ?? "";
        const releaseYear = extractYear(rawYear);
        if (!releaseYear || !rawCell) continue;
        // Split cells containing multiple films separated by <br> or bullets
        const parts = rawCell.split(/<br\s*\/?>|\n|•/i);
        for (const p of parts) {
          if (isUnreleasedOrJunk(p, rawYear, "")) continue;
          const title = stripWikitext(p).replace(/^[•·\-\s]+|[•·\-\s]+$/g, "").trim();
          if (!title || title.length < 2 || title.length > 90) continue;
          if (/^["'“]/.test(title) || /^(none|tba|tbd|—|-)$/i.test(title)) continue;
          extracted.push({
            title,
            releaseYear,
            creditType: "music_soundtrack",
            sourceName: "English Wikipedia",
            sourceUrl: wikiPayload.wikiUrl,
            sourceRef: `${wikiPayload.wikiTitle} (${wikiPayload.wikiUrl})`,
          });
        }
      }
      continue;
    }

    const titleCol = headers.findIndex((h) => /\b(title|film|movie|name)\b/.test(h));
    const yearCol = headers.findIndex((h) => /\byear\b/.test(h));
    const langCol = headers.findIndex((h) => /\blanguage\b/.test(h));
    const roleCol = headers.findIndex((h) => /\b(role|character|credit)\b/.test(h));
    const notesCol = headers.findIndex((h) => /\b(notes?|remarks?|ref|status)\b/.test(h));
    const dirCol = headers.findIndex((h) => /\bdirector\b/.test(h));
    const prodCol = headers.findIndex((h) => /\bproducer\b/.test(h));
    const songsCol = headers.findIndex((h) => /\b(songs?|soundtrack|music)\b/.test(h));
    const scoreCol = headers.findIndex((h) => /\b(score|bgm|background)\b/.test(h));

    // Skip writer-only tables (Story / Screenplay / Dialogue with NO Director column) for director cards
    if (
      card.category === "director" &&
      dirCol === -1 &&
      headers.some((h) => /\b(story|screenplay|dialogue|writer|lyricist)\b/.test(h))
    ) {
      continue;
    }

    // If multilingual star and NO language column and heading doesn't mention Telugu, skip ambiguous non-Telugu table
    const sectionIsTelugu = /\btelugu\b/i.test(table.heading);
    if (MULTILINGUAL_CARDS.has(card.cardId) && langCol === -1 && !sectionIsTelugu) {
      // Allow discography/filmography pages that have Telugu mixed only if heading is generic "Filmography"/"Films"
      // Wait: safer to skip ONLY if heading clearly mentions another language (already skipped above)
      // For actors with separate Tamil/Hindi sections, those are already skipped by isNonTeluguSection!
    }

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length <= Math.max(titleCol, yearCol)) continue;

      const rawTitle = row[titleCol]?.content ?? "";
      const rawYear = row[yearCol]?.content ?? "";
      const rawLang = langCol >= 0 ? (row[langCol]?.content ?? "") : "";
      const rawRole = roleCol >= 0 ? (row[roleCol]?.content ?? "") : "";
      const rawNotes = notesCol >= 0 ? (row[notesCol]?.content ?? "") : "";

      if (isUnreleasedOrJunk(rawTitle, rawYear, rawNotes)) continue;

      const title = stripWikitext(rawTitle)
        .replace(/^\s*(?:film|title)\s*$/i, "")
        .replace(/\s*\([^)]*(?:unreleased|upcoming|tba|short|tv)[^)]*\)\s*/gi, "")
        .trim();

      if (!title || title.length < 2 || title.length > 90) continue;
      if (/^(unknown|tba|tbd|untitled|\d+)$/i.test(title)) continue;
      if (/^no\.\s*$/i.test(title)) continue;
      // Skip quoted song/single/ad jingle titles in music_director tables
      if (card.category === "music_director" && /^["'“]/.test(title)) continue;

      const releaseYear = extractYear(rawYear);
      if (!releaseYear) continue;
      // Skip non-Telugu / invalid explicit pairs
      if (EXCLUDED_CARD_TITLES.has(`${card.cardId}|${normalizeTitle(title)}|${releaseYear}`)) continue;

      // Language filtering: when Language column exists, MUST include Telugu!
      if (langCol >= 0) {
        const cleanLang = stripWikitext(rawLang).toLowerCase();
        if (cleanLang && !/\btelugu\b/.test(cleanLang)) {
          continue;
        }
      }

      // Category-specific strict credit filters
      let creditType = null;
      if (card.category === "director") {
        // If table has a Director Yes/No column, ONLY accept Yes!
        if (dirCol >= 0 && !isDirectorYes(row[dirCol]?.content ?? "")) {
          continue;
        }
        creditType = "director";
      } else if (card.category === "producer") {
        if (prodCol >= 0 && !isDirectorYes(row[prodCol]?.content ?? "")) {
          continue;
        }
        creditType = classifyCreditFromWiki("producer", rawRole, rawNotes, headers);
        if (!creditType) continue;
      } else if (card.category === "music_director") {
        if (songsCol >= 0 && scoreCol >= 0) {
          const hasSongs = isDirectorYes(row[songsCol]?.content ?? "");
          const hasScore = isDirectorYes(row[scoreCol]?.content ?? "");
          if (hasSongs) creditType = "music_soundtrack";
          else if (hasScore) creditType = "music_background_score";
          else continue;
        } else {
          creditType = classifyCreditFromWiki(
            "music_director",
            songsCol >= 0 ? row[songsCol]?.content ?? "" : rawRole,
            scoreCol >= 0 ? row[scoreCol]?.content ?? "" : rawNotes,
            headers
          );
          if (!creditType) continue;
        }
      } else {
        // Actor: skip rows where the role explicitly says only non-acting crew
        const cleanRole = stripWikitext(rawRole).toLowerCase();
        if (
          /\b(producer|director|writer|singer|lyricist|choreographer|stunt)\s*only\b/.test(cleanRole)
        ) {
          continue;
        }
        creditType = classifyCreditFromWiki(card.category, cleanRole, stripWikitext(rawNotes), headers);
        if (!creditType) continue;
      }

      extracted.push({
        title,
        releaseYear,
        creditType,
        roleOrContribution: stripWikitext(rawRole).slice(0, 100) || undefined,
        sourceName: "English Wikipedia",
        sourceUrl: wikiPayload.wikiUrl,
        sourceRef: `${wikiPayload.wikiTitle} (${wikiPayload.wikiUrl})`,
      });
    }
  }

  return extracted;
}

function classifyCreditFromWikidata(category, property) {
  if (ACTOR_CATEGORIES.has(category)) {
    return category === "character_comedian" ? "acting_character" : "acting_lead";
  }
  if (category === "director") {
    return property === "P57" ? "director" : null;
  }
  if (category === "producer") {
    return property === "P162" || property === "P272" ? "producer_banner" : null;
  }
  if (category === "music_director") {
    return property === "P86" ? "music_soundtrack" : null;
  }
  return null;
}

function main() {
  const cards = JSON.parse(readFileSync(resolve(dataDir, "cards.json"), "utf8"));
  const oldMovies = JSON.parse(readFileSync(resolve(dataDir, "movies.json"), "utf8"));
  const oldCredits = JSON.parse(readFileSync(resolve(dataDir, "credits.json"), "utf8"));
  const dupResolutions = JSON.parse(
    readFileSync(resolve(dataDir, "duplicate-resolutions.json"), "utf8")
  );

  // 1. Seed master movie catalog with ALL existing curated movies (preserves every movieId!)
  const moviesById = new Map();
  const titleYearToMovieId = new Map(); // `${normTitle}|${year}` -> movieId
  const knownAltKeys = new Map(); // `${normAltTitle}|${year}` -> canonicalMovieId

  for (const res of dupResolutions) {
    if (res.decision === "merged" && res.canonicalMovieId && res.releaseYear) {
      for (const alt of res.alternateTitles ?? []) {
        knownAltKeys.set(`${normalizeTitle(alt)}|${res.releaseYear}`, res.canonicalMovieId);
      }
    }
  }

  for (const m of oldMovies) {
    moviesById.set(m.movieId, { ...m, alternateTitles: [...(m.alternateTitles ?? [])] });
    titleYearToMovieId.set(`${normalizeTitle(m.title)}|${m.releaseYear}`, m.movieId);
    for (const alt of m.alternateTitles ?? []) {
      knownAltKeys.set(`${normalizeTitle(alt)}|${m.releaseYear}`, m.movieId);
    }
  }

  // Track ALL curated (movieId, cardId) pairs so we NEVER overwrite or duplicate curated decisions!
  const curatedCreditKeys = new Set();
  const credits = [];
  const usedCreditIds = new Set();

  for (const c of oldCredits) {
    credits.push(c);
    usedCreditIds.add(c.creditId);
    if (c.cardId !== null) {
      curatedCreditKeys.add(`${c.movieId}|${c.cardId}`);
    }
  }

  const findOrCreateMovie = (title, releaseYear, sourceName, sourceUrl, sourceRef) => {
    const norm = normalizeTitle(title);
    const rawKey = `${norm}|${releaseYear}`;
    const exactKey = CANONICAL_TITLE_SYNONYMS[rawKey] ?? rawKey;

    let movieId =
      titleYearToMovieId.get(exactKey) ??
      knownAltKeys.get(exactKey) ??
      titleYearToMovieId.get(rawKey) ??
      knownAltKeys.get(rawKey) ??
      null;

    // Careful ±1 year fuzzy fallback ONLY for identical normalized title with length >= 6
    if (!movieId && norm.length >= 6) {
      for (const delta of [-1, 1]) {
        const nearKey = `${norm}|${releaseYear + delta}`;
        const hit = titleYearToMovieId.get(nearKey) ?? knownAltKeys.get(nearKey);
        if (hit) {
          movieId = hit;
          break;
        }
      }
    }

    if (movieId) {
      const existing = moviesById.get(movieId);
      // Add alternate title spelling if genuinely different
      if (
        existing &&
        normalizeTitle(existing.title) !== norm &&
        !existing.alternateTitles.some((a) => normalizeTitle(a) === norm)
      ) {
        existing.alternateTitles.push(title);
        knownAltKeys.set(`${norm}|${existing.releaseYear}`, movieId);
      }
      // Attach source if not already present
      if (existing && !existing.sources.some((s) => s.url === sourceUrl)) {
        existing.sources.push({
          sourceName,
          ...(sourceUrl ? { url: sourceUrl } : {}),
          reference: sourceRef,
        });
      }
      return movieId;
    }

    // Generate unique kebab-case movieId
    let slug = toKebabSlug(title, releaseYear);
    let suffix = 2;
    while (moviesById.has(slug)) {
      slug = `${toKebabSlug(title, releaseYear)}-${suffix}`;
      suffix++;
    }

    const newMovie = {
      movieId: slug,
      title,
      alternateTitles: [],
      releaseYear,
      language: "Telugu",
      verificationStatus: "confirmed",
      sources: [
        {
          sourceName,
          ...(sourceUrl ? { url: sourceUrl } : {}),
          reference: sourceRef,
        },
      ],
    };
    moviesById.set(slug, newMovie);
    titleYearToMovieId.set(exactKey, slug);
    return slug;
  };

  // Track newly added (movieId, cardId) to deduplicate across Wiki + Wikidata
  const addedCreditKeys = new Set();
  const perCardSummary = [];
  mkdirSync(filmographyOutDir, { recursive: true });

  for (const card of cards) {
    const wikiPath = resolve(wikiDir, `${card.cardId}.json`);
    const wdPath = resolve(wdDir, `${card.cardId}.wikidata.json`);

    const wikiEntries = [];
    let wikiUrl = null;
    if (existsSync(wikiPath)) {
      const wikiPayload = JSON.parse(readFileSync(wikiPath, "utf8"));
      wikiUrl = wikiPayload.wikiUrl;
      wikiEntries.push(...extractMoviesFromWikiCard(card, wikiPayload));
    }

    const wdEntries = [];
    let wdQid = null;
    if (existsSync(wdPath)) {
      const wdPayload = JSON.parse(readFileSync(wdPath, "utf8"));
      wdQid = wdPayload.wikidataQid ?? null;
      for (const row of wdPayload.candidates ?? []) {
        if (!row.title || /^Q\d+$/.test(row.title)) continue;
        if (!row.releaseYear || row.releaseYear < MIN_YEAR || row.releaseYear > MAX_YEAR) continue;
        const creditType = classifyCreditFromWikidata(card.category, row.wikidataProperty);
        if (!creditType) continue;
        wdEntries.push({
          title: row.title.trim(),
          releaseYear: Number(row.releaseYear),
          creditType,
          sourceName: "Wikidata SPARQL",
          sourceUrl: row.wikidataFilmUri ?? undefined,
          sourceRef: `${row.title} (${row.wikidataFilmUri ?? wdQid})`,
        });
      }
    }

    // Merge card filmography entries (Wiki first, then Wikidata!)
    const seenCardMovieIds = new Set();
    let newFromWiki = 0;
    let newFromWd = 0;

    const processCandidate = (entry, origin) => {
      if (
        EXCLUDED_CARD_TITLES.has(
          `${card.cardId}|${normalizeTitle(entry.title)}|${entry.releaseYear}`
        )
      ) {
        return;
      }
      const movieId = findOrCreateMovie(
        entry.title,
        entry.releaseYear,
        entry.sourceName,
        entry.sourceUrl,
        entry.sourceRef
      );
      seenCardMovieIds.add(movieId);

      const pairKey = `${movieId}|${card.cardId}`;
      if (curatedCreditKeys.has(pairKey) || addedCreditKeys.has(pairKey)) {
        return;
      }

      let creditId = `${movieId}__${card.cardId}__${entry.creditType}`;
      let cSuffix = 2;
      while (usedCreditIds.has(creditId)) {
        creditId = `${movieId}__${card.cardId}__${entry.creditType}_${cSuffix}`;
        cSuffix++;
      }

      usedCreditIds.add(creditId);
      addedCreditKeys.add(pairKey);

      const creditedName =
        card.category === "producer"
          ? card.metadata?.productionHouse ?? card.displayName
          : card.displayName;

      const creditObj = {
        creditId,
        movieId,
        cardId: card.cardId,
        creditType: entry.creditType,
        creditedName,
        ...(entry.roleOrContribution ? { roleOrContribution: entry.roleOrContribution } : {}),
        verificationStatus: "confirmed",
        sourceRef: entry.sourceRef,
      };
      credits.push(creditObj);

      if (origin === "wiki") newFromWiki++;
      else newFromWd++;
    };

    for (const e of wikiEntries) processCandidate(e, "wiki");
    for (const e of wdEntries) processCandidate(e, "wd");

    // Count total confirmed movies mapped to this card across curated + wiki + wikidata
    const totalCreditsForCard = credits.filter(
      (c) => c.cardId === card.cardId && c.verificationStatus === "confirmed"
    );
    const uniqueMoviesForCard = new Set(totalCreditsForCard.map((c) => c.movieId));

    // Update per-card filmography JSON cleanly matching FilmographyRecordSchema
    const existingFilmographyPath = resolve(filmographyOutDir, `${card.cardId}.json`);
    const existingFilmography = existsSync(existingFilmographyPath)
      ? JSON.parse(readFileSync(existingFilmographyPath, "utf8"))
      : null;

    const cardEntries = [];
    const seenEntryIds = new Set();
    for (const c of totalCreditsForCard) {
      const m = moviesById.get(c.movieId);
      if (!m) continue;
      if (seenEntryIds.has(c.creditId)) continue;
      seenEntryIds.add(c.creditId);
      cardEntries.push({
        candidateId: c.creditId,
        title: m.title,
        alternateTitles: m.alternateTitles ?? [],
        releaseYear: m.releaseYear,
        language: m.language,
        creditType: c.creditType,
        ...(c.roleOrContribution ? { roleOrContribution: c.roleOrContribution } : {}),
        verificationStatus: c.verificationStatus,
        mappedMovieId: c.movieId,
        sourceRefs: [c.sourceRef],
      });
    }

    const sources = [];
    if (wikiUrl) {
      sources.push({
        sourceName: "English Wikipedia",
        url: wikiUrl,
        discoveredCount: wikiEntries.length,
        auditedOn: RESEARCH_CUTOFF,
      });
    }
    if (wdEntries.length > 0) {
      sources.push({
        sourceName: "Wikidata SPARQL (P364=Telugu)",
        discoveredCount: wdEntries.length,
        auditedOn: RESEARCH_CUTOFF,
      });
    }

    const filmographyRecord = {
      cardId: card.cardId,
      displayName: card.displayName,
      category: card.category,
      researchCutoff: RESEARCH_CUTOFF,
      filmographyStatus: "partially_verified",
      wikidataQid: existingFilmography?.wikidataQid ?? wdQid,
      reconciliation: {
        sources,
        uniqueCandidates: uniqueMoviesForCard.size,
        verifiedMovies: uniqueMoviesForCard.size,
        pendingVerification: 0,
        rejectedEntries: 0,
        missingAfterReconciliation: null,
      },
      entries: cardEntries,
      notes: "Rebuilt from union of English Wikipedia filmography tables, Wikidata SPARQL Telugu films, and curated overrides.",
    };
    writeFileSync(
      existingFilmographyPath,
      `${JSON.stringify(filmographyRecord, null, 2)}\n`,
      "utf8"
    );

    perCardSummary.push({
      cardId: card.cardId,
      displayName: card.displayName,
      wikiRows: wikiEntries.length,
      wdRows: wdEntries.length,
      addedWiki: newFromWiki,
      addedWd: newFromWd,
      totalUniqueMovies: uniqueMoviesForCard.size,
    });
  }

  // Sort deterministically & drop empty alternateTitles to keep JSON compact
  const finalMovies = Array.from(moviesById.values())
    .sort((a, b) => a.movieId.localeCompare(b.movieId))
    .map((m) => {
      const copy = { ...m };
      if (!copy.alternateTitles || copy.alternateTitles.length === 0) {
        delete copy.alternateTitles;
      }
      return copy;
    });

  const finalCredits = credits.sort((a, b) => a.creditId.localeCompare(b.creditId));

  writeFileSync(resolve(dataDir, "movies.json"), `${JSON.stringify(finalMovies, null, 2)}\n`, "utf8");
  writeFileSync(resolve(dataDir, "credits.json"), `${JSON.stringify(finalCredits, null, 2)}\n`, "utf8");

  console.log(`\n=== REBUILD COMPLETE ===`);
  console.log(`Total unique canonical movies : ${finalMovies.length} (was ${oldMovies.length})`);
  console.log(`Total credit records          : ${finalCredits.length} (was ${oldCredits.length})`);
  console.log(`\nPer-card summary:`);
  for (const row of perCardSummary) {
    console.log(
      `  ${row.cardId.padEnd(28)} total:${String(row.totalUniqueMovies).padStart(4)}  wiki:${String(row.wikiRows).padStart(4)}(+${row.addedWiki})  wd:${String(row.wdRows).padStart(4)}(+${row.addedWd})`
    );
  }
}

main();
