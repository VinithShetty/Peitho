import type { ScoreDimension } from "@/lib/domain/enums";
import { SCORE_WEIGHTS, type StoredScores } from "./weights";

export interface DimView {
  key: ScoreDimension;
  label: string;
  weight: number;
  score: number;
  rationale: string;
}

/** Fixed rubric order → a stable position channel (Hook is always the first arc). */
export const DIMENSION_ORDER: { key: ScoreDimension; label: string }[] = [
  { key: "hook", label: "Hook" },
  { key: "clarity", label: "Clarity" },
  { key: "cta", label: "CTA" },
  { key: "brand_voice", label: "Voice" },
  { key: "policy", label: "Policy" },
];

export function toDimViews(scores: StoredScores): DimView[] {
  return DIMENSION_ORDER.map(({ key, label }) => ({
    key,
    label,
    weight: SCORE_WEIGHTS[key],
    score: scores[key].score,
    rationale: scores[key].rationale,
  }));
}
