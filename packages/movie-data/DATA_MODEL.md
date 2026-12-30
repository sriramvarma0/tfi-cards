# TFI Cards — Classic 52 Filmography & Data Model

This package holds the canonical static JSON dataset, individual per-card filmography audit records, deduplication/audit trails, relationship generator, and coverage reports for **Classic 52**.

> **Research Cutoff:** `2026-12-30`  
> **Current Completeness Status:** **All 52 cards are `partially_verified`**. The canonical catalogue currently contains **54 verified Telugu movies (2002–2025)** and **337 credit records** (`334` confirmed, `3` partially verified, `0` unresolved). Full multi-source historical filmography collection for all 52 personalities is **not yet complete** — the infrastructure below is designed to collect, deduplicate, audit, and promote the complete union without inventing credits.

---

## Directory Structure

```text
packages/movie-data/
├── data/
│   ├── cards.json                     # Frozen Classic 52 manifest (14, 10, 8, 4, 6, 5, 5)
│   ├── movies.json                    # Canonical deduplicated Telugu movie catalogue
│   ├── credits.json                   # Normalized credit records with provenance & status
│   ├── relationship-index.json        # Generated connection index (exported as RELATIONSHIP_INDEX & CONNECTION_INDEX)
│   ├── duplicate-resolutions.json     # Canonical decisions for alternate titles, sequels & review items
│   ├── audit-log.json                 # Traceable correction history
│   ├── filmographies/                 # 52 individual per-card filmography records (<cardId>.json)
│   └── reports/                       # Generated machine-readable audit outputs
│       ├── reconciliation-report.json # Global & per-card coverage, era & connection metrics
│       ├── card-coverage.csv          # Spreadsheet export of all 52 cards
│       └── review-credits.csv         # Spreadsheet export of all credit rows for manual review
├── scripts/
│   ├── generate-index.mjs             # Validator + deterministic index builder
│   ├── build-reports.mjs              # Reconciliation JSON & CSV report generator
│   └── collect-wikidata.mjs           # Polite rate-limited Wikidata SPARQL candidate collector
├── src/
│   ├── index.ts                       # Typed exports for runtime & tests
│   ├── graph.ts                       # Alias & lookup utilities
│   ├── normalize.ts                   # Title normalization, transliteration skeleton, duplicate detector, union
│   ├── dataset.test.ts                # Data integrity & policy tests
│   └── normalize.test.ts              # Deduplication & union tests
└── DATA_MODEL.md
```

---

## Credit-Accuracy Policy

`scripts/generate-index.mjs` only promotes a credit into `relationship-index.json` when:
1. `credit.verificationStatus === "confirmed"`
2. `credit.cardId !== null`
3. `movie.verificationStatus !== "unresolved"`
4. `credit.creditType` qualifies for the card's category:
   - **Acting cards** (`hero`, `heroine`, `character_comedian`, `villain`): `acting_lead`, `acting_supporting`, `acting_character`, `acting_cameo`, `acting_voice`, `acting_narration`, `acting_special_appearance`.
   - **Director cards** (`director`): `director` **only** (writing, producing, and acting cameos such as Puri Jagannadh in *Godfather* are preserved in `credits.json` but never count as director links).
   - **Producer cards** (`producer`): `producer_banner`, `producer_individual`, `producer_co_producer` **only**.
     - `producer_executive`, `presenter`, and `distributor` are **explicitly non-qualifying**.
     - *Mythri Movie Makers* maps **Naveen Yerneni** (`Y. Naveen`) and **Y. Ravi Shankar** (`Yalamanchili Ravi Shankar`) to one playable card (`mythri-movie-makers`).
     - *Vyjayanthi Movies* maps **C. Ashwini Dutt** (`C. Aswini Dutt`) and **Swapna Dutt** to one playable card (`vyjayanthi-movies`).
     - Sister banners / presenters (*GA2 Pictures* on *Bhale Bhale Magadivoy* and *Geetha Govindam*, co/executive credit on *Guntur Kaaram*) stay `partially_verified` and are tracked in `duplicate-resolutions.json`.
   - **Music director cards** (`music_director`): `music_soundtrack`, `music_background_score`, `music_additional`, `music_song_contributor` (kept distinct in `credits.json`, e.g. *Majili* separates Gopi Sundar's `music_soundtrack` from S. Thaman's `music_background_score`; *Magadheera* separates M. M. Keeravani's `music_soundtrack` from Kalyani Malik's `music_background_score`).

Multiple verified credits for the same card on one movie always deduplicate into **one** card-to-movie relationship.

---

## Era Priority Weights

Defined in `@tfi-cards/shared-types` (`DEFAULT_ERA_WEIGHTS`):
- **2015–2026:** `3`
- **2010–2014:** `2`
- **2000–2009:** `1`

Used purely for dataset density and roster evaluation — never removes valid older connections from gameplay.

---

## Filmography Collection & Reconciliation Workflow

```bash
# 1. Populate `wikidataQid` on cards in data/filmographies/<cardId>.json, then pull candidates:
npm run data:collect-wikidata --workspace=@tfi-cards/movie-data
#    (Single card: append `-- --card allu-arjun`)
#    Output goes to data/filmographies-raw/ as `unresolved` candidates — never auto-promoted.

# 2. Cross-check candidates against official credits, trailers, and established filmographies.
#    Merge verified Telugu movies into data/movies.json, verified credits into data/credits.json,
#    update data/filmographies/<cardId>.json, and record decisions in duplicate-resolutions.json.

# 3. Regenerate & validate the connection index:
npm run data:generate --workspace=@tfi-cards/movie-data
npm run data:validate --workspace=@tfi-cards/movie-data

# 4. Regenerate review reports & CSV exports:
npm run data:report --workspace=@tfi-cards/movie-data
```

### Correcting an Individual Credit (Audit Trail)

1. Edit the affected credit row in `data/credits.json` (and matching entry in `data/filmographies/<cardId>.json`).
2. Append an entry to `data/audit-log.json` recording `auditId`, `timestamp`, `actor`, `targetType`, `targetId`, `field`, `previousValue`, `newValue`, `reason`, and `sourceRef`.
3. Re-run `data:generate`, `data:report`, `npm run typecheck`, and `npm test`.

---

## Expanding to 75-Card or 100-Card Editions

Because the relationship graph is generated purely from normalized static JSON:
1. Keep existing `cardId`s frozen for backward compatibility.
2. Create an edition-specific manifest (or category quota table) rather than mutating Classic 52's frozen `CLASSIC_52_CATEGORY_QUOTAS`.
3. Add new cards with unique kebab-case `cardId`s and non-colliding `aliases`, then create their `data/filmographies/<cardId>.json` files.
4. Discover and verify **only their additional missing Telugu movies** into `data/movies.json` and map all overlapping credits in `data/credits.json`.
5. Run `data:generate` and `data:report` to rebuild the connection index and check for zero-connection cards, era balance, and alias collisions.
