import { z } from "zod";

/**
 * Minimal domain schema placeholders for future TFI Cards gameplay.
 * No gameplay logic is implemented in the initialization milestone.
 */
export const PersonalityCardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  roles: z.array(z.enum(["actor", "director", "composer", "writer", "producer"])).min(1),
  debutYear: z.number().int().min(1930).max(2030),
  notableMovies: z.array(z.string().min(1)),
});

export type PersonalityCard = z.infer<typeof PersonalityCardSchema>;

export const MovieRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  releaseYear: z.number().int().min(1930).max(2030),
  leadIds: z.array(z.string().min(1)).min(1),
  directorId: z.string().min(1),
});

export type MovieRecord = z.infer<typeof MovieRecordSchema>;
