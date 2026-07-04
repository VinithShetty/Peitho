import { getLLMClient, getStore, isMockMode } from "@/lib/config/server";
import { requireUserId } from "@/lib/auth/session";
import { ScoreBodySchema } from "@/lib/validation/generate";
import { estimateScoreCostUsd } from "@/lib/billing/estimate";
import { assertWithinSpendCaps } from "@/lib/billing/caps";
import { assertWithinRateLimit } from "@/lib/billing/ratelimit";
import { PeithoError, toErrorResponse } from "@/lib/http/errors";
import { round6 } from "@/lib/llm/cost";
import { scoreVariant } from "@/lib/scoring/score";
import { BRAND_VOICE_LABEL } from "@/lib/domain/enums";
import type { Brief, Generation } from "@/lib/domain/types";
import type { StoredScores } from "@/lib/scoring/weights";
import type { DataStore } from "@/lib/datastore/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ScoreItemResult {
  variantId: string;
  ok: boolean;
  scores?: StoredScores;
  composite?: number;
  rationale?: string;
  error?: { code: string; message: string };
}

/** Independent scoring pass, callable standalone (used to re-score an unscored
 *  variant). Per-item failures return 200 with `ok:false`; only pre-provider gate
 *  failures return the top-level error envelope. */
export async function POST(req: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  try {
    const userId = await requireUserId();
    const store = await getStore();
    const llm = getLLMClient();
    const mock = isMockMode();

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new PeithoError("VALIDATION_ERROR", "Request body must be JSON.");
    }
    const parsed = ScoreBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new PeithoError("VALIDATION_ERROR", "Invalid variant ids.", {
        details: parsed.error.flatten(),
      });
    }
    const { variantIds } = parsed.data;

    assertWithinRateLimit(userId, "score");
    const model = llm.defaultModel;
    await assertWithinSpendCaps({
      store,
      userId,
      isMock: mock,
      estimateUsd: estimateScoreCostUsd(model) * variantIds.length,
    });

    const briefCache = new Map<string, Brief>();
    const results: ScoreItemResult[] = [];

    for (const variantId of variantIds) {
      try {
        const variant = await store.getVariant(userId, variantId);
        if (variant.status === "failed" || !variant.headline) {
          results.push({
            variantId,
            ok: false,
            error: { code: "CONFLICT", message: "This variant has no copy to score." },
          });
          continue;
        }
        const brief = await loadBrief(store, userId, variant.generation_id, briefCache);
        const outcome = await scoreVariant(
          llm,
          {
            platform: brief.platform,
            brandVoiceLabel: BRAND_VOICE_LABEL[brief.brand_voice_preset],
            brandVoiceNote: brief.brand_voice_note ?? undefined,
            product: brief.product,
            offer: brief.offer,
            audience: brief.audience,
          },
          { headline: variant.headline ?? "", body: variant.body ?? "" },
          req.signal,
        );

        if (outcome.ok) {
          await store.updateVariant(userId, variantId, {
            scores: outcome.scores,
            composite_score: outcome.composite,
            score_rationale: outcome.rationale,
            status: "scored",
            cost_usd: round6(variant.cost_usd + outcome.costUsd),
            latency_ms: variant.latency_ms + outcome.latencyMs,
            error_code: null,
            error_message: null,
          });
          await store.recordUsage(userId, {
            generation_id: variant.generation_id,
            variant_id: variantId,
            kind: "score",
            provider: mock ? "mock" : "ollama",
            model: outcome.model,
            tokens_in: outcome.usage.tokensIn,
            tokens_out: outcome.usage.tokensOut,
            cost_usd: outcome.costUsd,
            latency_ms: outcome.latencyMs,
            ok: true,
          });
          results.push({
            variantId,
            ok: true,
            scores: outcome.scores,
            composite: outcome.composite,
            rationale: outcome.rationale,
          });
        } else {
          await store.updateVariant(userId, variantId, {
            error_code: `score_${outcome.code.toLowerCase()}`,
            error_message: outcome.reason,
          });
          results.push({
            variantId,
            ok: false,
            error: { code: outcome.code, message: outcome.reason },
          });
        }
      } catch {
        results.push({
          variantId,
          ok: false,
          error: { code: "NOT_FOUND", message: "Variant not found." },
        });
      }
    }

    return Response.json({ ok: true, results }, { headers: { "x-request-id": requestId } });
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}

async function loadBrief(
  store: DataStore,
  userId: string,
  generationId: string,
  cache: Map<string, Brief>,
): Promise<Brief> {
  const cached = cache.get(generationId);
  if (cached) return cached;
  const gen: Generation = await store.getGeneration(userId, generationId);
  const brief = await store.getBrief(userId, gen.brief_id);
  cache.set(generationId, brief);
  return brief;
}
