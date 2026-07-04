/**
 * Single source of truth for every number the reliability / cost / rate-limit
 * machinery uses. No secrets here — safe to import anywhere server-side.
 */

export interface ModelPrice {
  inputPer1k: number;
  outputPer1k: number;
  /** Approx chars-per-token for the pre-call estimate. */
  charsPerToken: number;
}

/**
 * USD price per 1,000 tokens. Real local models are free, but priced through
 * the SAME code path so switching to a cloud provider is a one-line add.
 * `mock` carries a synthetic price so the spend-cap machinery is demoable
 * end-to-end with no external account (see SPEND_MOCK).
 */
export const RATE_CARD: Record<string, ModelPrice> = {
  mock: { inputPer1k: 0.001, outputPer1k: 0.001, charsPerToken: 4 },
  "llama3.1": { inputPer1k: 0, outputPer1k: 0, charsPerToken: 4 },
  "llama3.1:8b": { inputPer1k: 0, outputPer1k: 0, charsPerToken: 4 },
  "llama3.1:70b": { inputPer1k: 0, outputPer1k: 0, charsPerToken: 4 },
  "gpt-4o-mini": { inputPer1k: 0.00015, outputPer1k: 0.0006, charsPerToken: 4 },
  "gpt-4o": { inputPer1k: 0.0025, outputPer1k: 0.01, charsPerToken: 4 },
  "claude-3-5-haiku": { inputPer1k: 0.0008, outputPer1k: 0.004, charsPerToken: 4 },

  // Groq (OpenAI-compatible, free tier) — approximate list prices so the cost
  // readout shows a realistic number even though the free tier doesn't charge.
  "llama-3.1-8b-instant": { inputPer1k: 0.00005, outputPer1k: 0.00008, charsPerToken: 4 },
  "llama-3.3-70b-versatile": { inputPer1k: 0.00059, outputPer1k: 0.00079, charsPerToken: 4 },
  "gemma2-9b-it": { inputPer1k: 0.0002, outputPer1k: 0.0002, charsPerToken: 4 },
};

/** Unknown model → priced like a cheap cloud tier so it can never look "free". */
export const UNKNOWN_MODEL_PRICE: ModelPrice = {
  inputPer1k: 0.001,
  outputPer1k: 0.002,
  charsPerToken: 4,
};

/** Hard wall-clock budgets (ms) per external call. */
export const TIMEOUTS = {
  generateMs: 45_000,
  scoreMs: 20_000,
  repairMs: 20_000,
} as const;

/** Retry policy — applies to RETRYABLE transport errors only. */
export const RETRY = {
  maxRetries: 3, // up to 4 attempts total (extra headroom for flaky free-tier rate limits)
  baseDelayMs: 400,
  maxDelayMs: 8_000,
  /** When a provider sends a rate-limit `Retry-After`, honor it up to this cap
   *  (higher than maxDelayMs) so a 429 actually waits out the window and succeeds,
   *  while staying within the serverless function budget. */
  maxRetryAfterMs: 20_000,
} as const;

/** How many scoring calls run at once. 1 = sequential — the single most effective
 *  guard against free-tier rate limits (Groq) and single-instance Ollama contention,
 *  which otherwise reject a burst of concurrent scoring requests. */
export const SCORE_CONCURRENCY = 1;

/** Spend caps (USD), enforced BEFORE the provider call from a pre-call estimate. */
export const SPEND_LIVE = {
  perRequestMaxUsd: 0.05,
  perUserDailyUsd: 1.0,
} as const;

/** Lowered daily cap in mock so a reviewer can trip DAILY_CAP_EXCEEDED on purpose. */
export const SPEND_MOCK = {
  perRequestMaxUsd: 0.05,
  perUserDailyUsd: 0.1,
} as const;

export function spendCaps(isMock: boolean) {
  return isMock ? SPEND_MOCK : SPEND_LIVE;
}

/** Per-user fixed-window rate limits, LLM-bearing routes only. */
export const RATE_LIMIT = {
  generate: { points: 10, windowSec: 60 },
  score: { points: 30, windowSec: 60 },
  regenerate: { points: 20, windowSec: 60 },
  ship: { points: 60, windowSec: 60 },
} as const;

/** Input-hardening clamps applied at the trust boundary. */
export const LIMITS = {
  variantCountMin: 3,
  variantCountMax: 6,
  productMaxChars: 120,
  offerMaxChars: 200,
  audienceMaxChars: 200,
  noteMaxChars: 500,
  /** Absurd upper guards on model output before platform enforcement. */
  headlineHardMax: 2_000,
  bodyHardMax: 4_000,
} as const;
