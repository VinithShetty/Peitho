import type { LLMClient, LLMResult, Usage } from "@/lib/llm/types";
import { LLMError } from "@/lib/llm/types";
import { classifyError, backoffDelayMs, sleep, withReliability } from "@/lib/llm/reliability";
import { extractJson } from "@/lib/llm/extract-json";
import { RETRY, TIMEOUTS } from "@/lib/config/constants";
import { buildSystemPrompt, buildUserPrompt, type GenerationInput } from "./prompt";
import {
  GenerationResponseSchema,
  GENERATION_REPAIR_HINT,
  VariantObjectSchema,
} from "./schema";
import { enforceVariant, type EnforcedVariant } from "./enforce";
import { VariantStreamExtractor } from "./stream-extractor";

export type GenEvent =
  | { type: "variant"; variant: EnforcedVariant }
  | {
      type: "variant_failed";
      slot: number;
      reason: string;
      code: "PARSE_FAILED" | "PROVIDER_UNAVAILABLE" | "TIMEOUT";
    }
  | {
      type: "gen_done";
      usage: Usage;
      costUsd: number;
      latencyMs: number;
      model: string;
      produced: number;
      expected: number;
      repaired: boolean;
    };

function maxTokensFor(n: number): number {
  return 120 + n * 220;
}

/**
 * Generate N variants from ONE streamed call. Variants are emitted the instant
 * their object closes in the stream. If the stream under-produces or the whole
 * buffer is invalid, ONE non-streaming repair pass fills the gaps. A per-variant
 * failure never fails the batch — missing slots surface as `variant_failed` and
 * the caller marks the generation `partial`.
 */
export async function* generateVariants(
  client: LLMClient,
  input: GenerationInput,
  callerSignal?: AbortSignal,
): AsyncGenerator<GenEvent, void, void> {
  const count = input.variantCount;
  const messages = [
    { role: "system" as const, content: buildSystemPrompt(input.platform, input.voice, count) },
    { role: "user" as const, content: buildUserPrompt(input) },
  ];

  const startedAt = Date.now();
  const produced = new Map<number, EnforcedVariant>();
  const streamedSlots = new Set<number>();
  let buffer = "";
  let streamResult: LLMResult | null = null;
  let attempt = 0;

  // ---- streaming attempts (retry only while nothing has been produced yet) ----
  for (;;) {
    const extractor = new VariantStreamExtractor();
    const ac = new AbortController();
    const onAbort = () => ac.abort(new LLMError("aborted", "caller aborted"));
    if (callerSignal) {
      if (callerSignal.aborted) throw new LLMError("aborted", "caller aborted");
      callerSignal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(
      () => ac.abort(new LLMError("timeout", "generation timed out")),
      TIMEOUTS.generateMs,
    );

    try {
      buffer = "";
      for await (const chunk of client.completeStream({
        messages,
        temperature: 0.85,
        maxTokens: maxTokensFor(count),
        timeoutMs: TIMEOUTS.generateMs,
        signal: ac.signal,
      })) {
        if (chunk.type === "delta") {
          buffer += chunk.text;
          for (const obj of extractor.push(chunk.text)) {
            const slot = obj.index;
            if (slot >= count || produced.has(slot)) continue;
            const parsed = VariantObjectSchema.safeParse(safeJson(obj.raw));
            if (!parsed.success) continue; // handled by the repair/finish phase
            const enforced = enforceVariant(input.platform, parsed.data, slot);
            produced.set(slot, enforced);
            streamedSlots.add(slot);
            yield { type: "variant", variant: enforced };
          }
        } else {
          streamResult = chunk.result;
        }
      }
      break; // stream completed normally
    } catch (raw) {
      const err = classifyError(raw, ac.signal);
      if (err.kind === "aborted") throw err;
      if (produced.size === 0 && err.retryable && attempt < RETRY.maxRetries) {
        attempt++;
        await sleep(backoffDelayMs(attempt - 1), callerSignal);
        continue;
      }
      break; // give up streaming; finish with whatever we have + a repair pass
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onAbort);
    }
  }

  // ---- one repair pass if we under-produced ----
  let repaired = false;
  let repairResult: LLMResult | null = null;
  if (produced.size < count) {
    try {
      // Route through withReliability so the repair call gets a HARD per-attempt
      // timeout (a raw client.complete has no wall clock — a hung provider would
      // otherwise block the batch forever).
      repairResult = await withReliability(
        (signal) =>
          client.complete({
            messages: [
              ...messages,
              { role: "assistant", content: buffer.slice(0, 6000) },
              {
                role: "user",
                content:
                  "Your previous output did not contain the required JSON. Return ONLY a single valid JSON object " +
                  `of this exact shape with exactly ${count} items, no prose, no fences:\n` +
                  GENERATION_REPAIR_HINT,
              },
            ],
            temperature: 0,
            maxTokens: maxTokensFor(count),
            timeoutMs: TIMEOUTS.repairMs,
            signal,
          }),
        { timeoutMs: TIMEOUTS.repairMs, maxRetries: 1, signal: callerSignal },
      );
      repaired = true;
      const whole = GenerationResponseSchema.safeParse(
        safeJson(extractJson(repairResult.text) ?? repairResult.text),
      );
      if (whole.success) {
        whole.data.variants.forEach((v, idx) => {
          if (idx < count && !produced.has(idx)) {
            produced.set(idx, enforceVariant(input.platform, v, idx));
          }
        });
      }
    } catch {
      // repair failed entirely — remaining slots surface as variant_failed below
    }
  }

  // Emit repair-recovered variants (not already streamed), then failures.
  for (let slot = 0; slot < count; slot++) {
    const v = produced.get(slot);
    if (v && !streamedSlots.has(slot)) {
      yield { type: "variant", variant: v };
    }
  }
  for (let slot = 0; slot < count; slot++) {
    if (!produced.has(slot)) {
      yield {
        type: "variant_failed",
        slot,
        reason: "The model returned unusable output after one repair attempt.",
        code: "PARSE_FAILED",
      };
    }
  }

  // ---- usage rollup (stream + repair) ----
  const usage: Usage = {
    tokensIn: (streamResult?.usage.tokensIn ?? 0) + (repairResult?.usage.tokensIn ?? 0),
    tokensOut: (streamResult?.usage.tokensOut ?? 0) + (repairResult?.usage.tokensOut ?? 0),
  };
  const model = streamResult?.model ?? repairResult?.model ?? client.defaultModel;
  const costUsd = (streamResult?.costUsd ?? 0) + (repairResult?.costUsd ?? 0);

  yield {
    type: "gen_done",
    usage,
    costUsd,
    latencyMs: Date.now() - startedAt,
    model,
    produced: produced.size,
    expected: count,
    repaired,
  };
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
