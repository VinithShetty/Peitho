import { z } from "zod";

/** One graded dimension as returned by the judge model. */
const DimensionScoreSchema = z.object({
  score: z.number().int().min(0).max(100),
  rationale: z.string().trim().min(1).max(400),
});

/**
 * RAW model output — the ONLY thing the judge is trusted to produce.
 * `.strict()` rejects extra keys (e.g. a smuggled "composite"/"total"), closing
 * the door on the model steering the server-computed composite. `flags` uses
 * `.catch([])` so a lone malformed flags array doesn't sink an otherwise-valid
 * grade; the five load-bearing scores have no `.catch` and must be valid.
 */
export const RawScoreSchema = z
  .object({
    hook: DimensionScoreSchema,
    clarity: DimensionScoreSchema,
    cta: DimensionScoreSchema,
    brand_voice: DimensionScoreSchema,
    policy: DimensionScoreSchema,
    overall: z.string().trim().min(1).max(400),
    flags: z.array(z.string().trim().min(1).max(120)).max(12).catch([]).default([]),
  })
  .strict();

export type RawScore = z.infer<typeof RawScoreSchema>;

export const SCORING_REPAIR_HINT =
  '{"hook":{"score":0,"rationale":""},"clarity":{"score":0,"rationale":""},' +
  '"cta":{"score":0,"rationale":""},"brand_voice":{"score":0,"rationale":""},' +
  '"policy":{"score":0,"rationale":""},"overall":"","flags":[]}';
