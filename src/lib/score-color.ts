/**
 * The ONE place a numeric score becomes a color or a band word.
 * Used by the dial, cards, history, and legends so "green = good" is
 * universal and never conflated with the (blue) accent.
 *
 * Banded (discrete), not a continuous gradient: a 79 and an 80 must look
 * meaningfully different because they cross a decision line.
 */
export type ScoreBand = "good" | "ok" | "warn" | "low" | "bad" | "none";

export function scoreBand(score: number | null | undefined): ScoreBand {
  if (score == null || Number.isNaN(score)) return "none";
  const s = Math.max(0, Math.min(100, score));
  if (s >= 80) return "good";
  if (s >= 60) return "ok";
  if (s >= 40) return "warn";
  if (s >= 20) return "low";
  return "bad";
}

/** CSS variable reference so the color themes automatically (dark/light). */
export function scoreColorVar(score: number | null | undefined): string {
  return `var(--score-${scoreBand(score)})`;
}

/** Colorblind-safe text channel: the band always has a word, never color alone. */
export const BAND_WORD: Record<ScoreBand, string> = {
  good: "strong",
  ok: "solid",
  warn: "mixed",
  low: "weak",
  bad: "poor",
  none: "unscored",
};

export const SCORE_TEXT_CLASS: Record<ScoreBand, string> = {
  good: "text-score-good",
  ok: "text-score-ok",
  warn: "text-score-warn",
  low: "text-score-low",
  bad: "text-score-bad",
  none: "text-score-none",
};
