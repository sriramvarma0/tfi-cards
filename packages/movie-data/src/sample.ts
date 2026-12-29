import type { MovieRecord, PersonalityCard } from "@tfi-cards/shared-types";

/**
 * Minimal starter dataset for verifying package wiring and schemas.
 * Full curated Telugu cinema dataset will be added in a future milestone.
 */
export const STARTER_PERSONALITIES: readonly PersonalityCard[] = [
  {
    id: "chiranjeevi",
    name: "Chiranjeevi",
    roles: ["actor", "producer"],
    debutYear: 1978,
    notableMovies: ["indra", "tagore", "gang-leader"],
  },
  {
    id: "ntr-jr",
    name: "N. T. Rama Rao Jr.",
    roles: ["actor"],
    debutYear: 2001,
    notableMovies: ["rrr", "aravinda-sametha", "simhadri"],
  },
  {
    id: "ss-rajamouli",
    name: "S. S. Rajamouli",
    roles: ["director", "writer"],
    debutYear: 2001,
    notableMovies: ["rrr", "baahubali-1", "eega"],
  },
  {
    id: "prabhas",
    name: "Prabhas",
    roles: ["actor"],
    debutYear: 2002,
    notableMovies: ["baahubali-1", "mirchi", "chatrapathi"],
  },
];

export const STARTER_MOVIES: readonly MovieRecord[] = [
  {
    id: "baahubali-1",
    title: "Baahubali: The Beginning",
    releaseYear: 2015,
    leadIds: ["prabhas"],
    directorId: "ss-rajamouli",
  },
  {
    id: "rrr",
    title: "RRR",
    releaseYear: 2022,
    leadIds: ["ntr-jr"],
    directorId: "ss-rajamouli",
  },
];
