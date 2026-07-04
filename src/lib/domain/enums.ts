/**
 * Canonical enums. These string sets are the single source of truth, mirrored
 * by the Postgres CHECK constraints AND the zod schemas so DB and app never
 * drift. (M1 supports exactly the four platforms the generation subsystem
 * fully implements; tiktok/x are deferred so we never generate for a surface
 * whose format rules we haven't shipped.)
 */
export const PLATFORM = [
  "facebook",
  "instagram",
  "google_search",
  "linkedin",
] as const;

export const BRAND_VOICE = ["bold", "friendly", "premium", "playful"] as const;

export const GEN_STATUS = [
  "pending",
  "streaming",
  "complete",
  "partial",
  "failed",
] as const;

export const VARIANT_STATUS = [
  "generated",
  "scoring",
  "scored",
  "edited",
  "failed",
] as const;

export const IMAGE_STATUS = ["none", "pending", "ready", "failed"] as const;
export const USAGE_KIND = ["generate", "score", "image"] as const;
export const PROVIDER = ["ollama", "mock", "openai", "anthropic"] as const;
export const PLAN = ["free", "pro", "team"] as const;

export const SCORE_DIMENSIONS = [
  "hook",
  "clarity",
  "cta",
  "brand_voice",
  "policy",
] as const;

export type Platform = (typeof PLATFORM)[number];
export type BrandVoice = (typeof BRAND_VOICE)[number];
export type GenStatus = (typeof GEN_STATUS)[number];
export type VariantStatus = (typeof VARIANT_STATUS)[number];
export type ImageStatus = (typeof IMAGE_STATUS)[number];
export type UsageKind = (typeof USAGE_KIND)[number];
export type Provider = (typeof PROVIDER)[number];
export type Plan = (typeof PLAN)[number];
export type ScoreDimension = (typeof SCORE_DIMENSIONS)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  google_search: "Google Search",
  linkedin: "LinkedIn",
};

export const BRAND_VOICE_LABEL: Record<BrandVoice, string> = {
  bold: "Bold",
  friendly: "Friendly",
  premium: "Premium",
  playful: "Playful",
};
