import { priceFor, round6 } from "@/lib/llm/cost";

/**
 * Pre-call estimate for a full generate+score batch. Token heuristics per variant:
 * generate ≈ 350 prompt + 180 completion; score ≈ 500 prompt + 120 completion.
 * Priced through the same rate card as actuals — 0 for real local Ollama, non-zero
 * for the synthetic `mock` price so the caps are demoable end-to-end.
 */
export function estimateBatchCostUsd(variantCount: number, model: string): number {
  const p = priceFor(model);
  const promptK = (variantCount * (350 + 500)) / 1000;
  const completionK = (variantCount * (180 + 120)) / 1000;
  return round6(promptK * p.inputPer1k + completionK * p.outputPer1k);
}

/** Estimate for a single independent score call (re-score of one variant). */
export function estimateScoreCostUsd(model: string): number {
  const p = priceFor(model);
  return round6((500 / 1000) * p.inputPer1k + (120 / 1000) * p.outputPer1k);
}
