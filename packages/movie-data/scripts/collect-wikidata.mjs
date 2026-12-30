import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Polite, rate-limited Wikidata SPARQL discovery collector for TFI Cards.
 *
 * Output is written to `data/filmographies-raw/<cardId>.wikidata.json` as
 * `unresolved` candidates ONLY. Records are never auto-promoted
 * into confirmed `movies.json` or `credits.json` without multi-source audit.
 *
 * Usage:
 *   npm run data:collect-wikidata --workspace=@tfi-cards/movie-data
 *   npm run data:collect-wikidata --workspace=@tfi-cards/movie-data -- --card nagarjuna
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");
const filmographyDir = resolve(dataDir, "filmographies");
const rawDir = resolve(dataDir, "filmographies-raw");

const SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";
const USER_AGENT =
  "TFICardsDataCollector/0.1 (local filmography audit; contact: repository maintainer)";
const REQUEST_DELAY_MS = 1000;
const TELUGU_QID = "Q8097"; // Telugu language

const PROPERTY_BY_CATEGORY = {
  hero: ["P161"],
  heroine: ["P161"],
  character_comedian: ["P161"],
  villain: ["P161"],
  director: ["P57"],
  producer: ["P162", "P272"],
  music_director: ["P86"],
};

/**
 * Verified additional producer entity QIDs so multi-entity producer cards
 * discover banner AND mapped individual producer candidates.
 */
const EXTRA_PRODUCER_QIDS = {
  "sri-venkateswara-creations": ["Q5276640"], // Dil Raju
  "geetha-arts": ["Q12990834"], // Allu Aravind
  "vyjayanthi-movies": ["Q56753554", "Q22958173"], // C. Ashwini Dutt, Swapna Dutt
};

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function buildQuery(qids, properties) {
  const unionBranches = [];
  for (const qid of qids) {
    for (const p of properties) {
      unionBranches.push(
        `{ ?film wdt:${p} wd:${qid} . BIND("${p}" AS ?prop) BIND("${qid}" AS ?matchedEntity) }`
      );
    }
  }

  return `
SELECT DISTINCT ?film ?filmLabel ?year ?prop ?matchedEntity WHERE {
  ${unionBranches.join(" UNION ")}
  ?film wdt:P31/wdt:P279* wd:Q11424 .
  ?film wdt:P364 wd:${TELUGU_QID} .
  OPTIONAL {
    ?film wdt:P577 ?pubDate .
    BIND(YEAR(?pubDate) AS ?year)
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,te". }
}
ORDER BY ?year ?filmLabel
`.trim();
}

async function fetchSparql(query) {
  const url = `${SPARQL_ENDPOINT}?format=json&query=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/sparql-results+json",
      "User-Agent": USER_AGENT,
    },
  });
  if (!response.ok) {
    throw new Error(`Wikidata query failed (${response.status} ${response.statusText})`);
  }
  return response.json();
}

async function main() {
  const args = process.argv.slice(2);
  const cardFlagIdx = args.indexOf("--card");
  const filterCardId = cardFlagIdx >= 0 ? args[cardFlagIdx + 1] : null;

  const cards = JSON.parse(readFileSync(resolve(dataDir, "cards.json"), "utf8"));
  mkdirSync(rawDir, { recursive: true });

  const targets = filterCardId
    ? cards.filter((c) => c.cardId === filterCardId)
    : cards;

  if (targets.length === 0) {
    console.error(`No card found matching --card ${filterCardId}`);
    process.exit(1);
  }

  let fetched = 0;
  let skippedNoQid = 0;
  let failed = 0;

  for (let i = 0; i < targets.length; i++) {
    const card = targets[i];
    const record = JSON.parse(
      readFileSync(resolve(filmographyDir, `${card.cardId}.json`), "utf8")
    );
    if (!record.wikidataQid) {
      skippedNoQid++;
      console.log(`SKIP ${card.cardId}: no wikidataQid configured yet.`);
      continue;
    }

    const qids = [
      record.wikidataQid,
      ...(EXTRA_PRODUCER_QIDS[card.cardId] ?? []),
    ];
    const props = PROPERTY_BY_CATEGORY[card.category] ?? ["P161"];
    const query = buildQuery(qids, props);

    try {
      const json = await fetchSparql(query);
      const rows = json.results?.bindings ?? [];
      const output = {
        cardId: card.cardId,
        displayName: card.displayName,
        wikidataQid: record.wikidataQid,
        queriedQids: qids,
        fetchedAt: new Date().toISOString(),
        source: "Wikidata SPARQL (discovery candidate list — requires corroboration)",
        count: rows.length,
        candidates: rows.map((row) => ({
          wikidataFilmUri: row.film?.value ?? null,
          title: row.filmLabel?.value ?? null,
          releaseYear: row.year?.value ? Number(row.year.value) : null,
          wikidataProperty: row.prop?.value ?? null,
          matchedEntityQid: row.matchedEntity?.value ?? record.wikidataQid,
          verificationStatus: "unresolved",
        })),
      };

      writeFileSync(
        resolve(rawDir, `${card.cardId}.wikidata.json`),
        `${JSON.stringify(output, null, 2)}\n`,
        "utf8"
      );
      fetched++;
      console.log(`[${i + 1}/${targets.length}] ${card.cardId}: ${rows.length} candidate(s)`);
    } catch (err) {
      failed++;
      console.error(`[${i + 1}/${targets.length}] FAIL ${card.cardId}: ${err.message}`);
    }

    if (i + 1 < targets.length) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  console.log(
    `Done. Fetched ${fetched}, skipped ${skippedNoQid} without QID, failed ${failed}.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
