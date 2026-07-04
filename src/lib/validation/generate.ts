import { z } from "zod";
import { BRAND_VOICE, PLATFORM } from "@/lib/domain/enums";
import { LIMITS } from "@/lib/config/constants";

export const BriefInputSchema = z.object({
  product: z.string().trim().min(3).max(LIMITS.productMaxChars),
  offer: z.string().trim().min(3).max(LIMITS.offerMaxChars),
  audience: z.string().trim().min(3).max(LIMITS.audienceMaxChars),
  brandVoice: z.enum(BRAND_VOICE),
  brandNote: z.string().trim().max(LIMITS.noteMaxChars).optional().default(""),
  platform: z.enum(PLATFORM),
  variantCount: z.coerce
    .number()
    .int()
    .min(LIMITS.variantCountMin)
    .max(LIMITS.variantCountMax),
});

export type BriefInput = z.infer<typeof BriefInputSchema>;

export const GenerateBodySchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    brief: BriefInputSchema,
  })
  .strict();

export type GenerateBody = z.infer<typeof GenerateBodySchema>;

export const ScoreBodySchema = z
  .object({
    variantIds: z.array(z.string().uuid()).min(1).max(LIMITS.variantCountMax),
  })
  .strict();

export const ShipBodySchema = z
  .object({
    channel: z.enum(["copy", "export_json", "export_csv"]).default("copy"),
  })
  .strict();
