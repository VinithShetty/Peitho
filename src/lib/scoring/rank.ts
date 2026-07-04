import type { Variant } from "@/lib/domain/types";
import { SCORE_DIMENSIONS } from "@/lib/domain/enums";

/**
 * Best-first comparator (safe on both client and server). Scored variants sort
 * by composite desc, then a deterministic tiebreak by dimension in weight-priority
 * order (hook → clarity → cta → brand_voice → policy), then by slot. Unscored /
 * failed variants sort last, keeping original slot order.
 */
export function compareVariants(a: Variant, b: Variant): number {
  const aScored = a.composite_score != null;
  const bScored = b.composite_score != null;

  if (aScored && bScored) {
    if (b.composite_score! !== a.composite_score!) {
      return b.composite_score! - a.composite_score!;
    }
    if (a.scores && b.scores) {
      for (const dim of SCORE_DIMENSIONS) {
        const d = b.scores[dim].score - a.scores[dim].score;
        if (d !== 0) return d;
      }
    }
    return a.slot - b.slot;
  }
  if (aScored) return -1; // scored before unscored
  if (bScored) return 1;
  return a.slot - b.slot; // both unscored: original order
}

export function rankVariants(variants: Variant[]): Variant[] {
  return [...variants].sort(compareVariants);
}
