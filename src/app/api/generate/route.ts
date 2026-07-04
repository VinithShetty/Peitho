import {
  activeProvider,
  getLLMClient,
  getStore,
  isMockMode,
} from "@/lib/config/server";
import { requireUserId } from "@/lib/auth/session";
import { GenerateBodySchema } from "@/lib/validation/generate";
import { LIMITS } from "@/lib/config/constants";
import { estimateBatchCostUsd } from "@/lib/billing/estimate";
import { assertWithinSpendCaps } from "@/lib/billing/caps";
import { assertWithinRateLimit } from "@/lib/billing/ratelimit";
import { PeithoError, toErrorResponse } from "@/lib/http/errors";
import { sseResponse } from "@/lib/http/stream";
import {
  replayGenerationBatch,
  runGenerationBatch,
} from "@/lib/pipeline/run-generation";
import type { Generation } from "@/lib/domain/types";
import type { GenStatus } from "@/lib/domain/enums";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 60s keeps us within Vercel's free Hobby cap. Mock and fast cloud models
// (e.g. Groq 8B) finish a 3–6 variant batch in a few seconds.
export const maxDuration = 60;

/** Generation statuses that are safe to replay (the batch is done being produced). */
const TERMINAL: ReadonlySet<GenStatus> = new Set(["complete", "partial", "failed"]);

export async function POST(req: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  try {
    const userId = await requireUserId();
    const store = await getStore();
    const llm = getLLMClient();
    const mock = isMockMode();
    await store.ensureProfile(userId);

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new PeithoError("VALIDATION_ERROR", "Request body must be JSON.");
    }
    const parsed = GenerateBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new PeithoError("VALIDATION_ERROR", "Some brief fields need fixing.", {
        details: parsed.error.flatten(),
      });
    }
    const { idempotencyKey, brief } = parsed.data;
    const variantCount = Math.min(
      LIMITS.variantCountMax,
      Math.max(LIMITS.variantCountMin, brief.variantCount),
    );

    // Replay a completed submit; refuse an in-flight one. A TERMINAL generation
    // (complete/partial/failed) is replayed from persistence — no provider call,
    // no billing. A still-running one (pending/streaming) is a genuine concurrent
    // duplicate → 409 (never re-run the pipeline, which would double-bill).
    const replayOrConflict = async (gen: Generation): Promise<Response> => {
      if (!TERMINAL.has(gen.status)) {
        throw new PeithoError(
          "CONFLICT",
          "This generation is already running. Give it a moment.",
        );
      }
      const briefRow = await store.getBrief(userId, gen.brief_id);
      return sseResponse(
        requestId,
        gen.id,
        (emit) => replayGenerationBatch({ store, userId, brief: briefRow, generation: gen, emit }),
        req.signal,
      );
    };

    // Idempotency pre-check — before any billing or provider call.
    const existing = await store.findGenerationByKey(userId, idempotencyKey);
    if (existing) return replayOrConflict(existing);

    // Pre-stream guards — return a JSON error before opening the stream.
    assertWithinRateLimit(userId, "generate");
    const model = llm.defaultModel;
    const estimate = estimateBatchCostUsd(variantCount, model);
    await assertWithinSpendCaps({ store, userId, isMock: mock, estimateUsd: estimate });

    const briefRow = await store.createBrief(userId, {
      product: brief.product,
      offer: brief.offer,
      audience: brief.audience,
      brand_voice_preset: brief.brandVoice,
      brand_voice_note: brief.brandNote || null,
      platform: brief.platform,
      variant_count: variantCount,
    });
    const { generation, deduped } = await store.createGeneration(userId, {
      brief_id: briefRow.id,
      idempotency_key: idempotencyKey,
      provider: activeProvider(),
      model,
      requested_count: variantCount,
      status: "streaming",
    });
    // A concurrent same-key request won the insert race: DO NOT run the pipeline
    // again (that path double-bills + collides on the (generation_id, slot) unique
    // constraint). Replay/refuse the existing generation instead.
    if (deduped) return replayOrConflict(generation);

    return sseResponse(
      requestId,
      generation.id,
      (emit, signal) =>
        runGenerationBatch({ store, llm, userId, brief: briefRow, generation, emit, signal }),
      req.signal,
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
