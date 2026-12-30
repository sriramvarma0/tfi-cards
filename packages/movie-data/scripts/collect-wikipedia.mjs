import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Fetches English Wikipedia filmography pages for all 52 Classic 52 cards via
 * the official MediaWiki API (action=parse&prop=sections / wikitext).
 * Writes raw wikitext snapshots to `data/filmographies-raw/wiki/<cardId>.json`.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, "..", "data");
const outDir = resolve(dataDir, "filmographies-raw", "wiki");
const UA = "TFICardsDataBuilder/0.2 (Telugu cinema card game filmography rebuild)";

// Canonical Wikipedia titles (checks "<Name> filmography" first when applicable)
const CARD_WIKI_PAGES = {
  chiranjeevi: ["Chiranjeevi filmography", "Chiranjeevi"],
  nagarjuna: ["Nagarjuna filmography", "Nagarjuna (actor)"],
  "pawan-kalyan": ["Pawan Kalyan filmography", "Pawan Kalyan"],
  "mahesh-babu": ["Mahesh Babu filmography", "Mahesh Babu"],
  prabhas: ["Prabhas filmography", "Prabhas"],
  "allu-arjun": ["Allu Arjun filmography", "Allu Arjun"],
  "jr-ntr": ["N. T. Rama Rao Jr. filmography", "N. T. Rama Rao Jr."],
  "ram-charan": ["Ram Charan filmography", "Ram Charan"],
  "nandamuri-balakrishna": ["Nandamuri Balakrishna filmography", "Nandamuri Balakrishna"],
  venkatesh: ["Venkatesh filmography", "Venkatesh (actor)"],
  "ravi-teja": ["Ravi Teja filmography", "Ravi Teja"],
  nani: ["Nani filmography", "Nani (actor)"],
  "rana-daggubati": ["Rana Daggubati filmography", "Rana Daggubati"],
  "naga-chaitanya": ["Naga Chaitanya filmography", "Naga Chaitanya"],
  "samantha-ruth-prabhu": ["Samantha Ruth Prabhu filmography", "Samantha Ruth Prabhu"],
  "rashmika-mandanna": ["Rashmika Mandanna filmography", "Rashmika Mandanna"],
  nayanthara: ["Nayanthara filmography", "Nayanthara"],
  "anushka-shetty": ["Anushka Shetty filmography", "Anushka Shetty"],
  "kajal-aggarwal": ["Kajal Aggarwal filmography", "Kajal Aggarwal"],
  "tamannaah-bhatia": ["Tamannaah Bhatia filmography", "Tamannaah Bhatia"],
  "pooja-hegde": ["Pooja Hegde filmography", "Pooja Hegde"],
  sreeleela: ["Sreeleela"],
  "shruti-haasan": ["Shruti Haasan filmography", "Shruti Haasan"],
  "keerthy-suresh": ["Keerthy Suresh filmography", "Keerthy Suresh"],
  "rao-ramesh": ["Rao Ramesh filmography", "Rao Ramesh"],
  "vennela-kishore": ["Vennela Kishore filmography", "Vennela Kishore"],
  brahmaji: ["Brahmaji"],
  sunil: ["Sunil filmography", "Sunil (actor)"],
  brahmanandam: ["Brahmanandam filmography", "Brahmanandam"],
  subbaraju: ["Subbaraju"],
  ali: ["Ali filmography", "Ali (actor)"],
  "rajendra-prasad": ["Rajendra Prasad filmography", "Rajendra Prasad (actor)"],
  "jagapathi-babu": ["Jagapathi Babu filmography", "Jagapathi Babu"],
  samuthirakani: ["Samuthirakani filmography", "P. Samuthirakani"],
  "mukesh-rishi": ["Mukesh Rishi"],
  "prakash-raj": ["Prakash Raj filmography", "Prakash Raj"],
  "ss-rajamouli": ["S. S. Rajamouli filmography", "S. S. Rajamouli"],
  sukumar: ["Sukumar (director)", "Sukumar"],
  "trivikram-srinivas": ["Trivikram Srinivas"],
  "puri-jagannadh": ["Puri Jagannadh filmography", "Puri Jagannadh"],
  "koratala-siva": ["Koratala Siva"],
  "anil-ravipudi": ["Anil Ravipudi"],
  "sri-venkateswara-creations": ["Sri Venkateswara Creations", "Dil Raju"],
  "sithara-entertainments": ["Suryadevara Naga Vamsi", "Sithara Entertainments"],
  "geetha-arts": ["Geetha Arts", "Allu Aravind"],
  "mythri-movie-makers": ["Mythri Movie Makers"],
  "vyjayanthi-movies": ["Vyjayanthi Movies", "C. Aswini Dutt"],
  "mm-keeravani": ["M. M. Keeravani filmography", "M. M. Keeravani discography", "M. M. Keeravani"],
  "devi-sri-prasad": ["Devi Sri Prasad discography", "Devi Sri Prasad"],
  "s-thaman": ["S. Thaman discography", "Thaman S discography", "Thaman S"],
  "anirudh-ravichander": ["Anirudh Ravichander discography", "Anirudh Ravichander"],
  "gopi-sundar": ["Gopi Sundar discography", "Gopi Sundar"],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, retries = 4) {
  for (let i = 0; i <= retries; i++) {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429 || res.status >= 500) {
      const wait = 1500 * (i + 1);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  throw new Error(`Failed after retries: ${url}`);
}

async function fetchBestWikitext(titles) {
  for (const title of titles) {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("format", "json");
    url.searchParams.set("redirects", "1");
    url.searchParams.set("prop", "revisions|info");
    url.searchParams.set("inprop", "url");
    url.searchParams.set("rvprop", "content");
    url.searchParams.set("rvslots", "main");
    url.searchParams.set("titles", title);

    const data = await fetchJson(url.toString());
    const page = Object.values(data.query?.pages ?? {})[0];
    if (!page || page.missing !== undefined) continue;
    const wikitext = page.revisions?.[0]?.slots?.main?.["*"] ?? "";
    if (wikitext.length > 500 && /\{\|\s*class=.*wikitable/i.test(wikitext)) {
      return {
        wikiTitle: page.title,
        wikiUrl:
          page.fullurl ??
          `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
        wikitext,
      };
    }
  }
  return null;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const cards = JSON.parse(readFileSync(resolve(dataDir, "cards.json"), "utf8"));
  const force = process.argv.includes("--force");

  let ok = 0;
  let missing = 0;
  let skipped = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const dest = resolve(outDir, `${card.cardId}.json`);
    if (existsSync(dest) && !force) {
      skipped++;
      continue;
    }

    const candidates = CARD_WIKI_PAGES[card.cardId] ?? [`${card.displayName} filmography`, card.displayName];
    try {
      const result = await fetchBestWikitext(candidates);
      if (!result) {
        missing++;
        console.log(`[${i + 1}/52] MISS ${card.cardId} (${candidates.join(", ")})`);
      } else {
        writeFileSync(
          dest,
          JSON.stringify(
            {
              cardId: card.cardId,
              displayName: card.displayName,
              category: card.category,
              fetchedAt: new Date().toISOString(),
              ...result,
            },
            null,
            2
          )
        );
        ok++;
        console.log(
          `[${i + 1}/52] OK   ${card.cardId} -> "${result.wikiTitle}" (${Math.round(result.wikitext.length / 1024)} KB)`
        );
      }
    } catch (err) {
      missing++;
      console.error(`[${i + 1}/52] FAIL ${card.cardId}: ${err.message}`);
    }
    await sleep(300);
  }

  console.log(`\nDone. OK=${ok}, SKIPPED=${skipped}, MISS/FAIL=${missing}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
