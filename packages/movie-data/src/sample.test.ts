import { MovieRecordSchema, PersonalityCardSchema } from "@tfi-cards/shared-types";
import { describe, expect, it } from "vitest";
import { STARTER_MOVIES, STARTER_PERSONALITIES } from "./sample";

describe("movie-data starter dataset", () => {
  it("conforms to shared card and movie schemas", () => {
    for (const personality of STARTER_PERSONALITIES) {
      expect(PersonalityCardSchema.safeParse(personality).success).toBe(true);
    }
    for (const movie of STARTER_MOVIES) {
      expect(MovieRecordSchema.safeParse(movie).success).toBe(true);
    }
  });

  it("contains unique personality and movie IDs", () => {
    const personalityIds = new Set(STARTER_PERSONALITIES.map((p) => p.id));
    expect(personalityIds.size).toBe(STARTER_PERSONALITIES.length);

    const movieIds = new Set(STARTER_MOVIES.map((m) => m.id));
    expect(movieIds.size).toBe(STARTER_MOVIES.length);
  });
});
