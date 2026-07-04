import type { Variant } from "@/lib/domain/types";
import type { StoredScores } from "@/lib/scoring/weights";

export type VariantViewStatus =
  | "skeleton"
  | "generated"
  | "scored"
  | "unscored"
  | "failed";

/** The client's per-variant view state — unifies live-stream and static render. */
export interface VariantView {
  id: string | null;
  slot: number;
  headline: string | null;
  body: string | null;
  status: VariantViewStatus;
  scores: StoredScores | null;
  composite: number | null;
  rationale: string | null;
  repaired: boolean;
  isShipped: boolean;
  failReason: string | null;
}

export function emptyView(slot: number): VariantView {
  return {
    id: null,
    slot,
    headline: null,
    body: null,
    status: "skeleton",
    scores: null,
    composite: null,
    rationale: null,
    repaired: false,
    isShipped: false,
    failReason: null,
  };
}

/** Map a persisted row into a view (static /brief/[id] + history). */
export function variantToView(v: Variant): VariantView {
  const status: VariantViewStatus =
    v.status === "failed"
      ? "failed"
      : v.composite_score != null
        ? "scored"
        : "unscored";
  return {
    id: v.id,
    slot: v.slot,
    headline: v.headline,
    body: v.body,
    status,
    scores: v.scores,
    composite: v.composite_score,
    rationale: v.score_rationale,
    repaired: false,
    isShipped: v.is_shipped,
    failReason: v.error_message,
  };
}

/** Best-first: scored by composite desc, then slot; unscored/failed/skeleton last. */
export function compareViews(a: VariantView, b: VariantView): number {
  const av = a.composite;
  const bv = b.composite;
  if (av != null && bv != null) {
    if (bv !== av) return bv - av;
    return a.slot - b.slot;
  }
  if (av != null) return -1;
  if (bv != null) return 1;
  return a.slot - b.slot;
}
