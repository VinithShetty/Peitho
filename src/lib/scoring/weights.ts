import type { ScoreDimension } from "@/lib/domain/enums";

/**
 * LOCKED composite weights — the ONE place they live. Must sum to 1.00.
 * The composite is ALWAYS computed on the server from validated raw scores;
 * the model is never asked for, and is never trusted for, a total.
 */
export const SCORE_WEIGHTS: Record<ScoreDimension, number> = {
  hook: 0.3,
  clarity: 0.25,
  cta: 0.2,
  brand_voice: 0.15,
  policy: 0.1,
};

// Dev-time invariant: guard against a typo drifting the weights off 1.0.
if (process.env.NODE_ENV !== "production") {
  const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 1) > 1e-9) {
    throw new Error(`SCORE_WEIGHTS must sum to 1.0, got ${sum}`);
  }
}

/** One graded dimension as returned by the judge model. */
export interface DimensionScore {
  score: number; // integer 0..100
  rationale: string;
}

/**
 * The full, validated judge output — stored verbatim in `variants.scores`
 * (jsonb) so per-dimension rationales survive to history and re-scores.
 */
export interface StoredScores {
  hook: DimensionScore;
  clarity: DimensionScore;
  cta: DimensionScore;
  brand_voice: DimensionScore;
  policy: DimensionScore;
  overall: string;
  flags: string[];
}

/** Pull the five integer dimension scores out of the stored rich object. */
export function dimensionScores(s: StoredScores): Record<ScoreDimension, number> {
  return {
    hook: s.hook.score,
    clarity: s.clarity.score,
    cta: s.cta.score,
    brand_voice: s.brand_voice.score,
    policy: s.policy.score,
  };
}

/**
 * Server-authoritative composite: weighted mean of the five dimension scores,
 * rounded to 1 decimal (0.0–100.0). Never derived from any model-provided total.
 */
export function computeComposite(scores: Record<ScoreDimension, number>): number {
  const raw =
    scores.hook * SCORE_WEIGHTS.hook +
    scores.clarity * SCORE_WEIGHTS.clarity +
    scores.cta * SCORE_WEIGHTS.cta +
    scores.brand_voice * SCORE_WEIGHTS.brand_voice +
    scores.policy * SCORE_WEIGHTS.policy;
  return Math.round(raw * 10) / 10;
}
