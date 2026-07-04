import { z } from "zod";
import { LIMITS } from "@/lib/config/constants";

/** One raw variant object as parsed from the model, pre-enforcement.
 *  Length is intentionally NOT enforced here (that is enforce.ts, which clamps
 *  or flags rather than rejecting). `.strip()` drops any hallucinated extra keys. */
export const VariantObjectSchema = z
  .object({
    headline: z.string().min(1, "empty headline").max(LIMITS.headlineHardMax),
    body: z.string().min(1, "empty body").max(LIMITS.bodyHardMax),
  })
  .strip();

export type VariantObject = z.infer<typeof VariantObjectSchema>;

/** Whole-response wrapper, used for the final whole-buffer parse + repair path. */
export const GenerationResponseSchema = z.object({
  variants: z.array(VariantObjectSchema).min(1).max(LIMITS.variantCountMax),
});

export type GenerationResponse = z.infer<typeof GenerationResponseSchema>;

export const GENERATION_REPAIR_HINT = '{"variants":[{"headline":"string","body":"string"}, ...]}';
