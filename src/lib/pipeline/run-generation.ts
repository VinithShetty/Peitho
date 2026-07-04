import "server-only";
import type { DataStore } from "@/lib/datastore/types";
import type { LLMClient } from "@/lib/llm/types";
import { LLMError } from "@/lib/llm/types";
import type { Brief, Generation, Variant } from "@/lib/domain/types";
import type { GenStatus } from "@/lib/domain/enums";
import { BRAND_VOICE_LABEL } from "@/lib/domain/enums";
import { round6 } from "@/lib/llm/cost";
import { SCORE_CONCURRENCY } from "@/lib/config/constants";
import { generateVariants } from "@/lib/generation/generate";
import { PLATFORMS } from "@/lib/generation/platforms";
import { VOICES } from "@/lib/generation/voices";
import type { GenerationInput } from "@/lib/generation/prompt";
import { scoreVariant } from "@/lib/scoring/score";
import type { ScoringContext } from "@/lib/scoring/prompt";
import type { GenerationSummary, PeithoSSEEvent } from "@/lib/http/sse";

type Emit = (ev: PeithoSSEEvent) => void;

/** Tiny async concurrency limiter (bounds simultaneous scoring calls). */
function limiter(max: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  const pump = () => {
    if (active < max && queue.length) {
      active++;
      queue.shift()!();
    }
  };
  return {
    acquire(): Promise<void> {
      return new Promise((res) => {
        queue.push(res);
        pump();
      });
    },
    release() {
      active--;
      pump();
    },
  };
}

function isAbort(e: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (e instanceof LLMError && e.kind === "aborted");
}

/**
 * The core loop: generate N variants (streamed), fire an INDEPENDENT scoring pass
 * per variant as it lands (bounded concurrency 3), persist everything, then
 * finalize the batch as complete | partial | failed. Emits the SSE protocol.
 * A per-variant failure never fails the batch; nothing throws out except a
 * client abort (which the caller handles silently).
 */
export async function runGenerationBatch(args: {
  store: DataStore;
  llm: LLMClient;
  userId: string;
  brief: Brief;
  generation: Generation;
  emit: Emit;
  signal: AbortSignal;
}): Promise<void> {
  const { store, llm, userId, brief, generation, emit, signal } = args;
  const startedAt = Date.now();

  emit({
    type: "generation_started",
    generationId: generation.id,
    briefId: brief.id,
    requestId: generation.id,
    variantCount: brief.variant_count,
    platform: brief.platform,
    brandVoice: brief.brand_voice_preset,
    replay: false,
    startedAt: new Date().toISOString(),
  });

  const input: GenerationInput = {
    platform: PLATFORMS[brief.platform],
    voice: VOICES[brief.brand_voice_preset],
    voiceNote: brief.brand_voice_note ?? undefined,
    product: brief.product,
    offer: brief.offer,
    audience: brief.audience,
    variantCount: brief.variant_count,
  };
  const scoringCtx: ScoringContext = {
    platform: brief.platform,
    brandVoiceLabel: BRAND_VOICE_LABEL[brief.brand_voice_preset],
    brandVoiceNote: brief.brand_voice_note ?? undefined,
    product: brief.product,
    offer: brief.offer,
    audience: brief.audience,
  };

  let totalCost = 0;
  const scoringTasks: Promise<void>[] = [];
  const lim = limiter(SCORE_CONCURRENCY);

  const scoreOne = async (row: Variant) => {
    await lim.acquire();
    try {
      const outcome = await scoreVariant(
        llm,
        scoringCtx,
        { headline: row.headline ?? "", body: row.body ?? "" },
        signal,
      );
      if (outcome.ok) {
        await store.updateVariant(userId, row.id, {
          scores: outcome.scores,
          composite_score: outcome.composite,
          score_rationale: outcome.rationale,
          status: "scored",
          cost_usd: round6(row.cost_usd + outcome.costUsd),
          latency_ms: row.latency_ms + outcome.latencyMs,
        });
        await store.recordUsage(userId, {
          generation_id: generation.id,
          variant_id: row.id,
          kind: "score",
          provider: generation.provider,
          model: outcome.model,
          tokens_in: outcome.usage.tokensIn,
          tokens_out: outcome.usage.tokensOut,
          cost_usd: outcome.costUsd,
          latency_ms: outcome.latencyMs,
          ok: true,
        });
        totalCost += outcome.costUsd;
        emit({
          type: "variant_scored",
          variantId: row.id,
          scores: outcome.scores,
          composite: outcome.composite,
          rationale: outcome.rationale,
          repaired: outcome.repaired,
        });
      } else {
        await store.updateVariant(userId, row.id, {
          error_code: `score_${outcome.code.toLowerCase()}`,
          error_message: outcome.reason,
        });
        await store.recordUsage(userId, {
          generation_id: generation.id,
          variant_id: row.id,
          kind: "score",
          provider: generation.provider,
          model: outcome.model,
          tokens_in: 0,
          tokens_out: 0,
          cost_usd: 0,
          latency_ms: outcome.latencyMs,
          ok: false,
          error_code: outcome.code,
        });
        emit({
          type: "variant_unscored",
          variantId: row.id,
          reason: outcome.reason,
          code: outcome.code,
        });
      }
    } finally {
      lim.release();
    }
  };

  let aborted = false;
  try {
    for await (const ev of generateVariants(llm, input, signal)) {
      if (ev.type === "variant") {
        const row = await store.createVariant(userId, {
          generation_id: generation.id,
          slot: ev.variant.slot,
          headline: ev.variant.headline,
          body: ev.variant.body,
          status: "generated",
        });
        emit({ type: "variant_generated", variant: row });
        scoringTasks.push(scoreOne(row));
      } else if (ev.type === "variant_failed") {
        const row = await store.createVariant(userId, {
          generation_id: generation.id,
          slot: ev.slot,
          status: "failed",
        });
        await store.updateVariant(userId, row.id, {
          error_code: ev.code,
          error_message: ev.reason,
        });
        emit({
          type: "variant_failed",
          variantId: row.id,
          slot: ev.slot,
          reason: ev.reason,
          code: ev.code,
        });
      } else {
        // gen_done
        totalCost += ev.costUsd;
        await store.recordUsage(userId, {
          generation_id: generation.id,
          kind: "generate",
          provider: generation.provider,
          model: ev.model,
          tokens_in: ev.usage.tokensIn,
          tokens_out: ev.usage.tokensOut,
          cost_usd: ev.costUsd,
          latency_ms: ev.latencyMs,
          ok: ev.produced > 0,
        });
      }
    }
  } catch (e) {
    if (isAbort(e, signal)) aborted = true; // client disconnected
    // otherwise degrade gracefully and finalize with whatever we produced
  }

  // Always drain in-flight scoring tasks and finalize the generation to a TERMINAL
  // status (complete | partial | failed) — even on abort — so a stuck 'streaming'
  // row can never poison an idempotent replay of a retried submit.
  await Promise.allSettled(scoringTasks);
  const { status, summary } = await persistFinalStatus({
    store,
    userId,
    generation,
    brief,
    startedAt,
    totalCost,
  });

  if (aborted) {
    // The client is gone: DB is finalized, but don't emit to a dead stream.
    throw new LLMError("aborted", "client disconnected");
  }
  emit({
    type: "done",
    generationId: generation.id,
    status,
    summary,
    completedAt: new Date().toISOString(),
  });
}

/** Replay an already-completed generation from persistence — no provider call, no billing. */
export async function replayGenerationBatch(args: {
  store: DataStore;
  userId: string;
  brief: Brief;
  generation: Generation;
  emit: Emit;
}): Promise<void> {
  const { store, userId, brief, generation, emit } = args;
  emit({
    type: "generation_started",
    generationId: generation.id,
    briefId: brief.id,
    requestId: generation.id,
    variantCount: brief.variant_count,
    platform: brief.platform,
    brandVoice: brief.brand_voice_preset,
    replay: true,
    startedAt: new Date().toISOString(),
  });

  const variants = await store.listVariantsByGeneration(userId, generation.id);
  for (const v of variants) {
    if (v.status === "failed") {
      emit({
        type: "variant_failed",
        variantId: v.id,
        slot: v.slot,
        reason: v.error_message ?? "This variant didn't generate.",
        code: "PARSE_FAILED",
      });
      continue;
    }
    emit({ type: "variant_generated", variant: v });
    if (v.scores && v.composite_score != null) {
      emit({
        type: "variant_scored",
        variantId: v.id,
        scores: v.scores,
        composite: v.composite_score,
        rationale: v.score_rationale ?? v.scores.overall,
        repaired: false,
      });
    } else {
      emit({
        type: "variant_unscored",
        variantId: v.id,
        reason: v.error_message ?? "Not scored.",
        code: "PARSE_FAILED",
      });
    }
  }

  const scored = variants.filter((v) => v.composite_score != null);
  emit({
    type: "done",
    generationId: generation.id,
    status: generation.status,
    summary: {
      total: brief.variant_count,
      generated: variants.filter((v) => v.status !== "failed").length,
      scored: scored.length,
      failed: variants.filter((v) => v.status === "failed").length,
      unscored: variants.filter((v) => v.status !== "failed" && v.composite_score == null).length,
      bestVariantId: scored[0]?.id ?? null,
      actualCostUsd: generation.total_cost_usd,
      latencyMs: generation.total_latency_ms,
      model: generation.model,
    },
    completedAt: new Date().toISOString(),
  });
}

async function persistFinalStatus(args: {
  store: DataStore;
  userId: string;
  generation: Generation;
  brief: Brief;
  startedAt: number;
  totalCost: number;
}): Promise<{ status: GenStatus; summary: GenerationSummary }> {
  const { store, userId, generation, brief, startedAt, totalCost } = args;
  const variants = await store.listVariantsByGeneration(userId, generation.id);
  const generated = variants.filter((v) => v.status !== "failed").length;
  const scored = variants.filter((v) => v.composite_score != null).length;
  const failed = variants.filter((v) => v.status === "failed").length;
  const unscored = generated - scored;
  const status: GenStatus =
    generated === 0 ? "failed" : failed > 0 || unscored > 0 ? "partial" : "complete";
  const best = variants.find((v) => v.composite_score != null) ?? null;
  const latencyMs = Date.now() - startedAt;
  const cost = round6(totalCost);

  await store.updateGeneration(userId, generation.id, {
    status,
    total_cost_usd: cost,
    total_latency_ms: latencyMs,
  });

  return {
    status,
    summary: {
      total: brief.variant_count,
      generated,
      scored,
      failed,
      unscored,
      bestVariantId: best?.id ?? null,
      actualCostUsd: cost,
      latencyMs,
      model: generation.model,
    },
  };
}
