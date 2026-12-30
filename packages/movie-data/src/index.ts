import type {
  AuditLogEntry,
  Card,
  Credit,
  DuplicateResolution,
  Movie,
  RelationshipIndex,
} from "@tfi-cards/shared-types";
import auditLogJson from "../data/audit-log.json";
import cardsJson from "../data/cards.json";
import creditsJson from "../data/credits.json";
import duplicateResolutionsJson from "../data/duplicate-resolutions.json";
import moviesJson from "../data/movies.json";
import relationshipIndexJson from "../data/relationship-index.json";

export const CLASSIC_52_CARDS = cardsJson as readonly Card[];
export const MOVIES = moviesJson as readonly Movie[];
export const CREDITS = creditsJson as readonly Credit[];
export const RELATIONSHIP_INDEX = relationshipIndexJson as RelationshipIndex;
export const CONNECTION_INDEX = RELATIONSHIP_INDEX;
export const DUPLICATE_RESOLUTIONS = duplicateResolutionsJson as readonly DuplicateResolution[];
export const AUDIT_LOG = auditLogJson as readonly AuditLogEntry[];

export * from "./graph";
export * from "./normalize";
