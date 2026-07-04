import "server-only";
import type { CompleteParams, LLMClient, LLMResult, StreamChunk, Usage } from "./types";
import { LLMError } from "./types";
import {
  actualCostUsd,
  estimatePromptTokens,
  estimateTokensFromText,
} from "./cost";

const MODEL = "mock";
const CHUNK = 8;
const CHUNK_DELAY_MS = 10;

/**
 * Zero-setup demo provider. DETERMINISTIC (no Math.random): output is a pure
 * function of the prompt, so the same brief reproduces byte-for-byte and tests
 * are stable. It weaves the actual brief (product/offer/audience) into believable
 * copy, streams in small chunks so the SSE path is real, and deliberately
 * exercises the JSON-repair path on ~1 in 6 scoring calls.
 *
 * Demo levers (put these words in the Product field): "failgen" drops a variant
 * (→ partial batch); "failscore" makes scoring throw (→ unscored variant).
 */
export class MockLLMClient implements LLMClient {
  readonly name = "mock" as const;
  readonly defaultModel = MODEL;

  async complete(params: CompleteParams): Promise<LLMResult> {
    let done: LLMResult | null = null;
    for await (const c of this.completeStream(params)) {
      if (c.type === "done") done = c.result;
    }
    return done!;
  }

  async *completeStream(
    params: CompleteParams,
  ): AsyncGenerator<StreamChunk, void, void> {
    const startedAt = performance.now();
    const prompt = params.messages.map((m) => m.content).join("\n");
    // Detect mode from SERVER-controlled markers only. "Ad Quality Judge" appears
    // in the scoring system prompt and can never be forged by an untrusted brief
    // field (which — e.g. ad copy about a song "hook" — must NOT flip us to scoring).
    // Both repair prompts open with "Your previous output".
    const isRepair = /your previous output/i.test(prompt);
    const isScore = /Ad Quality Judge/.test(prompt);

    const brief = parseBrief(prompt);

    // Demo lever: force a failing score so the "unscored" state is demoable.
    if (isScore && !isRepair && /failscore/i.test(brief.product)) {
      await delay(30, params.signal);
      throw new LLMError("server", "Mock scorer forced failure (demo lever)");
    }

    const body = isScore
      ? renderScore(prompt, isRepair)
      : renderGenerate(brief, prompt, isRepair);

    for (let i = 0; i < body.length; i += CHUNK) {
      if (params.signal?.aborted) throw abortErr();
      await delay(CHUNK_DELAY_MS, params.signal);
      yield { type: "delta", text: body.slice(i, i + CHUNK) };
    }

    const usage: Usage = {
      tokensIn: estimatePromptTokens(params.messages, MODEL),
      tokensOut: estimateTokensFromText(body, MODEL),
    };
    yield {
      type: "done",
      result: {
        text: body,
        usage,
        model: MODEL,
        latencyMs: Math.round(performance.now() - startedAt),
        costUsd: actualCostUsd(usage, MODEL),
        finishReason: "stop",
      },
    };
  }
}

/* ----------------------------- generation ----------------------------- */

interface ParsedBrief {
  product: string;
  offer: string;
  audience: string;
  count: number;
}

function parseBrief(prompt: string): ParsedBrief {
  const grab = (key: string): string => {
    const m = prompt.match(new RegExp(`${key}\\s*:\\s*(.+)`, "i"));
    return m ? m[1].trim().replace(/\s+/g, " ").slice(0, 200) : "";
  };
  const countMatch =
    prompt.match(/Write\s+(\d+)\s+distinct/i) ??
    prompt.match(/exactly\s+(\d+)\s+objects/i) ??
    prompt.match(/Generate\s+(\d+)\s+ad/i);
  return {
    product: grab("product") || "your product",
    offer: grab("offer") || "a limited-time offer",
    audience: grab("audience") || "your audience",
    count: countMatch ? Math.max(1, Math.min(6, Number(countMatch[1]))) : 3,
  };
}

function renderGenerate(brief: ParsedBrief, prompt: string, isRepair: boolean): string {
  const seed = hash(brief.product + brief.offer + brief.audience);
  // Demo lever: drop the last variant on the first pass so the batch is partial.
  const dropLast = !isRepair && /failgen/i.test(brief.product);
  const n = dropLast ? Math.max(1, brief.count - 1) : brief.count;

  const variants = [];
  for (let i = 0; i < n; i++) {
    variants.push(makeVariant(brief, seed, i));
  }
  return JSON.stringify({ variants });
}

function makeVariant(brief: ParsedBrief, seed: number, slot: number) {
  const product = phrase(brief.product, 34, /\b(that|which|for|to|with)\b|[—,;:]/i);
  const audience = phrase(brief.audience, 26, /\b(who|that|which|where)\b|[—,;:]/i);
  const offer = phrase(brief.offer, 40, /[—,;:]|\bthen\b/i);
  const h = HEADLINES[(seed + slot) % HEADLINES.length];
  const b = BODIES[(seed + slot * 3) % BODIES.length];
  return {
    headline: fill(h, { product, audience, offer }),
    body: fill(b, { product, audience, offer }),
  };
}

const HEADLINES = [
  "{product} — built for {audience}.",
  "{audience}: {offer}, no catch.",
  "Less noise. More shipped.",
  "The tool {audience} actually keep.",
  "{offer} — start today.",
  "Your mornings, back on your side.",
];

const BODIES = [
  "{product} helps {audience} get more done before noon. {offer} — cancel anytime.",
  "Built for {audience} who are done guessing. {offer}, and keep what you make.",
  "No fluff, no lock-in. {offer} to try it and feel the difference in a week.",
  "Plenty of {audience} switched for a reason. {offer}, and see why in your first session.",
];

function fill(t: string, v: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? k);
}

/** Trim a free-text field to a clean noun phrase: cut at the first clause boundary
 *  (who/that/for/comma/dash…), then clamp to a word boundary, drop trailing punctuation. */
function phrase(s: string, max: number, stop: RegExp): string {
  let t = s.trim();
  const m = t.match(stop);
  if (m && m.index != null && m.index > 8) t = t.slice(0, m.index).trim();
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, "").trim();
  return t.replace(/[.,;:]+$/, "");
}

/* ------------------------------- scoring ------------------------------- */

function renderScore(prompt: string, isRepair: boolean): string {
  const variantText = extractBlock(prompt, "AD_VARIANT") || prompt;
  const seed = hash(variantText);

  const dims = {
    hook: band(60 + (seed % 38)),
    clarity: band(58 + ((seed >> 2) % 40)),
    cta: band(48 + ((seed >> 4) % 46)),
    brand_voice: band(60 + ((seed >> 6) % 38)),
    policy: band(80 + ((seed >> 8) % 20)),
  };

  const flags: string[] = [];
  if (dims.cta.score < 60) flags.push("CTA is passive — no clear next action");
  if (dims.policy.score < 88) flags.push("Borderline urgency phrasing");

  const obj = {
    hook: { score: dims.hook.score, rationale: RAT.hook[dims.hook.i] },
    clarity: { score: dims.clarity.score, rationale: RAT.clarity[dims.clarity.i] },
    cta: { score: dims.cta.score, rationale: RAT.cta[dims.cta.i] },
    brand_voice: {
      score: dims.brand_voice.score,
      rationale: RAT.brand_voice[dims.brand_voice.i],
    },
    policy: { score: dims.policy.score, rationale: RAT.policy[dims.policy.i] },
    overall: OVERALL[seed % OVERALL.length],
    flags,
  };

  const json = JSON.stringify(obj);
  // On ~1 in 6 first attempts, wrap in a fence + prose so the repair path fires.
  if (!isRepair && seed % 6 === 0) {
    return "Sure! Here is the score:\n```json\n" + json.slice(0, -1) + "\n(the closing brace is missing)";
  }
  return json;
}

function band(raw: number): { score: number; i: number } {
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const i = score >= 78 ? 0 : score >= 58 ? 1 : 2;
  return { score, i };
}

const RAT = {
  hook: [
    "Opens on a concrete tension the reader feels in the first few words.",
    "A workable opening, though the angle is familiar rather than surprising.",
    "The lede is buried; the first line does little to stop the scroll.",
  ],
  clarity: [
    "The offer and its benefit are legible in a single read, no jargon.",
    "Mostly clear, but one clause asks the reader to work for the point.",
    "The value proposition is vague and could describe many products.",
  ],
  cta: [
    "A single, specific, low-friction action closes the copy.",
    "A call to action exists but lacks urgency or a reason to act now.",
    "No clear next step — the reader is left without a prompt.",
  ],
  brand_voice: [
    "Tone and register sit squarely inside the requested voice.",
    "On-voice overall, with one phrase that drifts off register.",
    "The tone fights the brief — wrong register for the audience.",
  ],
  policy: [
    "Clean and review-ready: no unsupported claims or restricted phrasing.",
    "Safe overall, though one phrase edges toward unverifiable urgency.",
    "Contains a claim likely to trip platform review.",
  ],
};

const OVERALL = [
  "A clear, confident hook let down slightly by a soft close — tighten the CTA to lift it.",
  "Strong voice and a legible offer; the weakest link is a familiar opening line.",
  "Reads clean and on-brand, but nothing here yet forces the click.",
  "Solid, safe, and specific — a dependable variant without a standout angle.",
];

/* ------------------------------ helpers ------------------------------- */

function extractBlock(prompt: string, tag: string): string {
  const m = prompt.match(new RegExp(`<<<${tag}>>>([\\s\\S]*?)<<<END_${tag}>>>`));
  return m ? m[1] : "";
}
function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortErr());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(abortErr());
      },
      { once: true },
    );
  });
}
function abortErr(): Error {
  const e = new Error("Aborted");
  e.name = "AbortError";
  return e;
}
