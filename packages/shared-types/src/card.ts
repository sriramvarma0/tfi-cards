import { z } from "zod";

export const CardCategorySchema = z.enum([
  "hero",
  "heroine",
  "character_comedian",
  "villain",
  "director",
  "producer",
  "music_director",
]);

export type CardCategory = z.infer<typeof CardCategorySchema>;

export const CLASSIC_52_CATEGORY_QUOTAS: Readonly<Record<CardCategory, number>> = {
  hero: 14,
  heroine: 10,
  character_comedian: 8,
  villain: 4,
  director: 6,
  producer: 5,
  music_director: 5,
};

export const CLASSIC_52_TOTAL_CARDS = 52;

export const CardMetadataSchema = z
  .object({
    productionHouse: z.string().min(1).optional(),
    representedProducers: z.array(z.string().min(1)).optional(),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type CardMetadata = z.infer<typeof CardMetadataSchema>;

export const CardSchema = z
  .object({
    cardId: z
      .string()
      .min(1)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "cardId must be kebab-case"),
    displayName: z.string().min(1),
    category: CardCategorySchema,
    aliases: z.array(z.string().min(1)),
    metadata: CardMetadataSchema.default({}),
  })
  .strict();

export type Card = z.infer<typeof CardSchema>;

export const CreditTypeSchema = z.enum([
  "acting_lead",
  "acting_supporting",
  "acting_character",
  "acting_cameo",
  "acting_voice",
  "acting_narration",
  "acting_special_appearance",
  "director",
  "producer_banner",
  "producer_individual",
  "producer_co_producer",
  "producer_executive",
  "presenter",
  "distributor",
  "music_soundtrack",
  "music_background_score",
  "music_additional",
  "music_song_contributor",
]);

export type CreditType = z.infer<typeof CreditTypeSchema>;

export const ACTING_CREDIT_TYPES: ReadonlySet<CreditType> = new Set([
  "acting_lead",
  "acting_supporting",
  "acting_character",
  "acting_cameo",
  "acting_voice",
  "acting_narration",
  "acting_special_appearance",
]);

export const PRODUCER_CREDIT_TYPES: ReadonlySet<CreditType> = new Set([
  "producer_banner",
  "producer_individual",
  "producer_co_producer",
]);

export const NON_QUALIFYING_PRODUCER_CREDIT_TYPES: ReadonlySet<CreditType> = new Set([
  "producer_executive",
  "presenter",
  "distributor",
]);

export const MUSIC_CREDIT_TYPES: ReadonlySet<CreditType> = new Set([
  "music_soundtrack",
  "music_background_score",
  "music_additional",
  "music_song_contributor",
]);

export const VerificationStatusSchema = z.enum([
  "confirmed",
  "partially_verified",
  "unresolved",
]);

export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const SourceProvenanceSchema = z
  .object({
    sourceName: z.string().min(1),
    url: z.string().url().optional(),
    reference: z.string().min(1),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type SourceProvenance = z.infer<typeof SourceProvenanceSchema>;

export const MovieSchema = z
  .object({
    movieId: z
      .string()
      .min(1)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "movieId must be kebab-case"),
    title: z.string().min(1),
    alternateTitles: z.array(z.string().min(1)).optional(),
    releaseYear: z.number().int().min(1930).max(2030),
    language: z.string().min(1),
    verificationStatus: VerificationStatusSchema,
    sources: z.array(SourceProvenanceSchema).min(1),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type Movie = z.infer<typeof MovieSchema>;

export const CreditSchema = z
  .object({
    creditId: z.string().min(1),
    movieId: z.string().min(1),
    cardId: z.string().min(1).nullable(),
    creditType: CreditTypeSchema,
    creditedName: z.string().min(1),
    roleOrContribution: z.string().min(1).optional(),
    verificationStatus: VerificationStatusSchema,
    sourceRef: z.string().min(1),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type Credit = z.infer<typeof CreditSchema>;

export const EraWeightBandSchema = z
  .object({
    minYear: z.number().int(),
    maxYear: z.number().int(),
    weight: z.number().nonnegative(),
  })
  .strict();

export const EraWeightConfigSchema = z
  .object({
    bands: z.array(EraWeightBandSchema).min(1),
    fallbackWeight: z.number().nonnegative(),
  })
  .strict();

export type EraWeightConfig = z.infer<typeof EraWeightConfigSchema>;

/**
 * Default movie-era priority weighting for dataset evaluation and density analysis.
 * Does NOT invalidate genuine older movie connections.
 */
export const DEFAULT_ERA_WEIGHTS: EraWeightConfig = {
  bands: [
    { minYear: 2015, maxYear: 2026, weight: 3 },
    { minYear: 2010, maxYear: 2014, weight: 2 },
    { minYear: 2000, maxYear: 2009, weight: 1 },
  ],
  fallbackWeight: 1,
};

export const RelationshipIndexStatsSchema = z
  .object({
    totalCards: z.number().int().nonnegative(),
    totalMovies: z.number().int().nonnegative(),
    confirmedMovies: z.number().int().nonnegative(),
    partiallyVerifiedMovies: z.number().int().nonnegative(),
    unresolvedMovies: z.number().int().nonnegative(),
    totalCredits: z.number().int().nonnegative(),
    confirmedCredits: z.number().int().nonnegative(),
    partiallyVerifiedCredits: z.number().int().nonnegative(),
    unresolvedCredits: z.number().int().nonnegative(),
    confirmedCardMovieLinks: z.number().int().nonnegative(),
    totalUndirectedCardPairs: z.number().int().nonnegative(),
    cardsWithNoConnections: z.array(z.string()),
    cardEraWeightedScores: z.record(z.string(), z.number().nonnegative()),
  })
  .strict();

export const RelationshipIndexSchema = z
  .object({
    schemaVersion: z.number().int().positive(),
    cardIds: z.array(z.string()),
    movieIds: z.array(z.string()),
    cardToMovies: z.record(z.string(), z.array(z.string())),
    movieToCards: z.record(z.string(), z.array(z.string())),
    cardAdjacency: z.record(z.string(), z.record(z.string(), z.array(z.string()))),
    stats: RelationshipIndexStatsSchema,
  })
  .strict();

export type RelationshipIndex = z.infer<typeof RelationshipIndexSchema>;

export const FilmographyStatusSchema = z.enum([
  "not_started",
  "collecting",
  "reconciliation_needed",
  "partially_verified",
  "complete_to_audit_standard",
]);

export type FilmographyStatus = z.infer<typeof FilmographyStatusSchema>;

export const FilmographyEntrySchema = z
  .object({
    candidateId: z.string().min(1),
    title: z.string().min(1),
    alternateTitles: z.array(z.string().min(1)).default([]),
    releaseYear: z.number().int().min(1930).max(2030).nullable(),
    language: z.string().min(1),
    creditType: CreditTypeSchema,
    roleOrContribution: z.string().min(1).optional(),
    verificationStatus: VerificationStatusSchema,
    mappedMovieId: z.string().min(1).nullable(),
    sourceRefs: z.array(z.string().min(1)).min(1),
    rejectionReason: z.string().min(1).optional(),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type FilmographyEntry = z.infer<typeof FilmographyEntrySchema>;

export const FilmographySourceAuditSchema = z
  .object({
    sourceName: z.string().min(1),
    url: z.string().url().optional(),
    discoveredCount: z.number().int().nonnegative(),
    auditedOn: z.string().min(1),
    notes: z.string().min(1).optional(),
  })
  .strict();

export const FilmographyReconciliationSchema = z
  .object({
    sources: z.array(FilmographySourceAuditSchema),
    uniqueCandidates: z.number().int().nonnegative(),
    verifiedMovies: z.number().int().nonnegative(),
    pendingVerification: z.number().int().nonnegative(),
    rejectedEntries: z.number().int().nonnegative(),
    missingAfterReconciliation: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const FilmographyRecordSchema = z
  .object({
    cardId: z.string().min(1),
    displayName: z.string().min(1),
    category: CardCategorySchema,
    researchCutoff: z.string().min(1),
    filmographyStatus: FilmographyStatusSchema,
    wikidataQid: z.string().regex(/^Q\d+$/).nullable(),
    reconciliation: FilmographyReconciliationSchema,
    entries: z.array(FilmographyEntrySchema),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type FilmographyRecord = z.infer<typeof FilmographyRecordSchema>;

export const DuplicateResolutionSchema = z
  .object({
    resolutionId: z.string().min(1),
    decision: z.enum(["merged", "distinct_same_title", "needs_review"]),
    canonicalMovieId: z.string().min(1).nullable(),
    relatedMovieIds: z.array(z.string().min(1)),
    alternateTitles: z.array(z.string().min(1)),
    releaseYear: z.number().int().min(1930).max(2030).nullable(),
    reason: z.string().min(1),
    sourceRef: z.string().min(1),
  })
  .strict();

export type DuplicateResolution = z.infer<typeof DuplicateResolutionSchema>;

export const AuditLogEntrySchema = z
  .object({
    auditId: z.string().min(1),
    timestamp: z.string().min(1),
    actor: z.string().min(1),
    targetType: z.enum(["card", "movie", "credit", "filmography", "duplicate_resolution"]),
    targetId: z.string().min(1),
    field: z.string().min(1),
    previousValue: z.string().nullable(),
    newValue: z.string().nullable(),
    reason: z.string().min(1),
    sourceRef: z.string().min(1),
  })
  .strict();

export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const EraBreakdownSchema = z
  .object({
    y2015_2026: z.number().int().nonnegative(),
    y2010_2014: z.number().int().nonnegative(),
    y2000_2009: z.number().int().nonnegative(),
    pre2000: z.number().int().nonnegative(),
  })
  .strict();

export const CardCoverageMetricsSchema = z
  .object({
    cardId: z.string().min(1),
    displayName: z.string().min(1),
    category: CardCategorySchema,
    filmographyStatus: FilmographyStatusSchema,
    totalDistinctMoviesDiscovered: z.number().int().nonnegative(),
    totalVerifiedMovies: z.number().int().nonnegative(),
    pendingVerificationMovies: z.number().int().nonnegative(),
    rejectedEntries: z.number().int().nonnegative(),
    totalConnectionsToOtherCards: z.number().int().nonnegative(),
    distinctConnectingMovies: z.number().int().nonnegative(),
    uniqueConnectedCards: z.number().int().nonnegative(),
    weightedConnectionScore: z.number().nonnegative(),
    moviesByEra: EraBreakdownSchema,
    connectionsByEra: EraBreakdownSchema,
  })
  .strict();

export type CardCoverageMetrics = z.infer<typeof CardCoverageMetricsSchema>;

export const ReconciliationReportSchema = z
  .object({
    schemaVersion: z.number().int().positive(),
    researchCutoff: z.string().min(1),
    totals: z
      .object({
        totalCards: z.number().int().nonnegative(),
        totalUniqueMovies: z.number().int().nonnegative(),
        verifiedMovies: z.number().int().nonnegative(),
        partiallyVerifiedMovies: z.number().int().nonnegative(),
        unresolvedMovies: z.number().int().nonnegative(),
        totalCredits: z.number().int().nonnegative(),
        confirmedCredits: z.number().int().nonnegative(),
        partiallyVerifiedCredits: z.number().int().nonnegative(),
        unresolvedCredits: z.number().int().nonnegative(),
        totalRejectedFilmographyEntries: z.number().int().nonnegative(),
        totalPendingFilmographyEntries: z.number().int().nonnegative(),
        totalUndirectedCardPairs: z.number().int().nonnegative(),
        cardsWithNoConnections: z.array(z.string()),
        moviesByEra: EraBreakdownSchema,
        filmographyStatusCounts: z.record(z.string(), z.number().int().nonnegative()),
      })
      .strict(),
    cards: z.array(CardCoverageMetricsSchema),
    unresolvedOrPartialCredits: z.array(
      z.object({
        creditId: z.string(),
        movieId: z.string(),
        cardId: z.string().nullable(),
        creditType: CreditTypeSchema,
        creditedName: z.string(),
        verificationStatus: VerificationStatusSchema,
        notes: z.string().optional(),
      })
    ),
    duplicateResolutionsCount: z.number().int().nonnegative(),
    needsReviewDuplicatesCount: z.number().int().nonnegative(),
  })
  .strict();

export type ReconciliationReport = z.infer<typeof ReconciliationReportSchema>;
