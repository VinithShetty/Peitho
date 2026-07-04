import type { LLMClient, Usage } from "@/lib/llm/types";
import { LLMError } from "@/lib/llm/types";
import { completeStructured } from "@/lib/llm/structured";
import { TIMEOUTS } from "@/lib/config/constants";
import { computeComposite, type StoredScores } from "./weights";
import { RawScoreSchema, SCORING_REPAIR_HINT } from "./schema";
import {
  buildScoringUserTurn,
  scoringSystemPrompt,
  type ScoringContext,
  type ScoringVariantInput,
} from "./prompt";

export type UnscoredCode = "PARSE_FAILED" | "PROVIDER_UNAVAILABLE" | "TIMEOUT";

export type ScoreOutcome =
  | {
      ok: true;
      scores: StoredScores;
      composite: number;
      rationale: string;
      repaired: boolean;
      usage: Usage;
      costUsd: number;
      latencyMs: number;
      model: string;
    }
  | {
      ok: false;
      code: UnscoredCode;
      reason: string;
      usage: Usage;
      costUsd: number;
      latencyMs: number;
      model: string;
    };

/**
 * Independent scoring pass. A SEPARATE call from generation (different system
 * prompt, temperature 0.1, no shared history) so the judge has no ego investment
 * in copy it did not write. Composite is computed SERVER-SIDE from validated raw
 * scores. Any failure yields an `ok:false` (Unscored) outcome — never throws.
 */
export async function scoreVariant(
  client: LLMClient,
  ctx: ScoringContext,
  variant: ScoringVariantInput,
  callerSignal?: AbortSignal,
): Promise<ScoreOutcome> {
  const model = client.defaultModel;
  const started = Date.now();
  const messages = [
    { role: "system" as const, content: scoringSystemPrompt(ctx.platform) },
    { role: "user" as const, content: buildScoringUserTurn(ctx, variant) },
  ];

  try {
    const { data, raw, repaired } = await completeStructured(
      client,
      { messages, temperature: 0.1, maxTokens: 700, timeoutMs: TIMEOUTS.scoreMs, seed: 7, signal: callerSignal },
      RawScoreSchema,
      { repairHint: SCORING_REPAIR_HINT },
    );

    const scores: StoredScores = data;
    const composite = computeComposite({
      hook: scores.hook.score,
      clarity: scores.clarity.score,
      cta: scores.cta.score,
      brand_voice: scores.brand_voice.score,
      policy: scores.policy.score,
    });

    return {
      ok: true,
      scores,
      composite,
      rationale: scores.overall,
      repaired,
      usage: raw.usage,
      costUsd: raw.costUsd,
      latencyMs: Date.now() - started,
      model: raw.model,
    };
  } catch (e) {
    const { code, reason } = classifyScoreFailure(e);
    return {
      ok: false,
      code,
      reason,
      usage: { tokensIn: 0, tokensOut: 0 },
      costUsd: 0,
      latencyMs: Date.now() - started,
      model,
    };
  }
}

function classifyScoreFailure(e: unknown): { code: UnscoredCode; reason: string } {
  if (e instanceof LLMError) {
    if (e.kind === "schema")
      return { code: "PARSE_FAILED", reason: "Scoring returned invalid output after one repair." };
    if (e.kind === "timeout")
      return { code: "TIMEOUT", reason: "Scoring timed out." };
    return { code: "PROVIDER_UNAVAILABLE", reason: "The model was unavailable for scoring." };
  }
  return { code: "PROVIDER_UNAVAILABLE", reason: "Scoring failed unexpectedly." };
}
