import "server-only";
import type {
  Brief,
  Generation,
  Profile,
  UsageEvent,
  Variant,
} from "@/lib/domain/types";
import { computeComposite, type StoredScores } from "@/lib/scoring/weights";
import { compareVariants } from "@/lib/scoring/rank";
import {
  ConflictError,
  NotFoundError,
  type CreateBriefInput,
  type CreateGenerationInput,
  type CreateUsageEventInput,
  type CreateVariantInput,
  type DataStore,
  type GenerationPatch,
  type VariantPatch,
} from "./types";

export const DEMO_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "demo@peitho.local",
  name: "Demo Marketer",
} as const;

function nowIso(): string {
  return new Date().toISOString();
}
function uuid(): string {
  return crypto.randomUUID();
}

/**
 * Zero-external-account store for PEITHO_MOCK. Process-singleton in-memory Maps,
 * seeded with the demo user + one example generation so History isn't empty on
 * first load. Ownership is enforced by filtering every read on `user_id`, giving
 * behavior identical to the RLS-scoped live store. (History resets on restart —
 * documented trade-off for a zero-setup demo.)
 */
export class LocalDataStore implements DataStore {
  private profiles = new Map<string, Profile>();
  private briefs = new Map<string, Brief>();
  private generations = new Map<string, Generation>();
  private variants = new Map<string, Variant>();
  private usage = new Map<string, UsageEvent>();
  /** Serializes read-modify-write ops so concurrent async writes can't race. */
  private lock: Promise<unknown> = Promise.resolve();

  constructor() {
    this.seed();
  }

  private guard<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /* ------------------------------ profiles ------------------------------ */

  async getProfile(userId: string): Promise<Profile> {
    const p = this.profiles.get(userId);
    if (!p) throw new NotFoundError("profile not found");
    return { ...p };
  }

  async ensureProfile(
    userId: string,
    email: string | null = null,
    name: string | null = null,
  ): Promise<Profile> {
    return this.guard(() => {
      let p = this.profiles.get(userId);
      if (!p) {
        p = {
          id: userId,
          email,
          display_name: name,
          plan: "free",
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        this.profiles.set(userId, p);
      }
      return { ...p };
    });
  }

  /* ------------------------------- briefs ------------------------------- */

  async createBrief(userId: string, input: CreateBriefInput): Promise<Brief> {
    const b: Brief = {
      id: uuid(),
      user_id: userId,
      product: input.product,
      offer: input.offer,
      audience: input.audience,
      brand_voice_preset: input.brand_voice_preset,
      brand_voice_note: input.brand_voice_note ?? null,
      platform: input.platform,
      variant_count: input.variant_count,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    this.briefs.set(b.id, b);
    return { ...b };
  }

  async getBrief(userId: string, briefId: string): Promise<Brief> {
    const b = this.briefs.get(briefId);
    if (!b || b.user_id !== userId) throw new NotFoundError("brief not found");
    return { ...b };
  }

  async listBriefs(userId: string, limit = 50): Promise<Brief[]> {
    return [...this.briefs.values()]
      .filter((b) => b.user_id === userId)
      .sort((a, z) => z.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((b) => ({ ...b }));
  }

  /* ----------------------------- generations ---------------------------- */

  async createGeneration(
    userId: string,
    input: CreateGenerationInput,
  ): Promise<{ generation: Generation; deduped: boolean }> {
    return this.guard(() => {
      const existing = [...this.generations.values()].find(
        (g) => g.user_id === userId && g.idempotency_key === input.idempotency_key,
      );
      if (existing) return { generation: { ...existing }, deduped: true };

      const g: Generation = {
        id: uuid(),
        user_id: userId,
        brief_id: input.brief_id,
        idempotency_key: input.idempotency_key,
        status: input.status ?? "pending",
        provider: input.provider,
        model: input.model,
        requested_count: input.requested_count,
        total_cost_usd: 0,
        total_latency_ms: 0,
        error_code: null,
        error_message: null,
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      this.generations.set(g.id, g);
      return { generation: { ...g }, deduped: false };
    });
  }

  async getGeneration(userId: string, generationId: string): Promise<Generation> {
    const g = this.generations.get(generationId);
    if (!g || g.user_id !== userId) throw new NotFoundError("generation not found");
    return { ...g };
  }

  async findGenerationByKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<Generation | null> {
    const g = [...this.generations.values()].find(
      (x) => x.user_id === userId && x.idempotency_key === idempotencyKey,
    );
    return g ? { ...g } : null;
  }

  async updateGeneration(
    userId: string,
    generationId: string,
    patch: GenerationPatch,
  ): Promise<Generation> {
    return this.guard(() => {
      const g = this.generations.get(generationId);
      if (!g || g.user_id !== userId) throw new NotFoundError("generation not found");
      const next = { ...g, ...patch, updated_at: nowIso() };
      this.generations.set(generationId, next);
      return { ...next };
    });
  }

  async listGenerations(
    userId: string,
    opts: { limit?: number; briefId?: string } = {},
  ): Promise<Generation[]> {
    return [...this.generations.values()]
      .filter((g) => g.user_id === userId && (!opts.briefId || g.brief_id === opts.briefId))
      .sort((a, z) => z.created_at.localeCompare(a.created_at))
      .slice(0, opts.limit ?? 50)
      .map((g) => ({ ...g }));
  }

  /* ------------------------------- variants ----------------------------- */

  async createVariant(userId: string, input: CreateVariantInput): Promise<Variant> {
    const v: Variant = {
      id: uuid(),
      user_id: userId,
      generation_id: input.generation_id,
      slot: input.slot,
      headline: input.headline ?? null,
      body: input.body ?? null,
      scores: null,
      composite_score: null,
      score_rationale: null,
      status: input.status ?? "generated",
      is_shipped: false,
      cost_usd: 0,
      latency_ms: 0,
      image_url: null,
      image_status: "none",
      error_code: null,
      error_message: null,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    this.variants.set(v.id, v);
    return { ...v };
  }

  async getVariant(userId: string, variantId: string): Promise<Variant> {
    const v = this.variants.get(variantId);
    if (!v || v.user_id !== userId) throw new NotFoundError("variant not found");
    return { ...v };
  }

  async updateVariant(
    userId: string,
    variantId: string,
    patch: VariantPatch,
  ): Promise<Variant> {
    return this.guard(() => {
      const v = this.variants.get(variantId);
      if (!v || v.user_id !== userId) throw new NotFoundError("variant not found");
      const next = { ...v, ...patch, updated_at: nowIso() };
      this.variants.set(variantId, next);
      return { ...next };
    });
  }

  async listVariantsByGeneration(
    userId: string,
    generationId: string,
  ): Promise<Variant[]> {
    return [...this.variants.values()]
      .filter((v) => v.user_id === userId && v.generation_id === generationId)
      .map((v) => ({ ...v }))
      .sort(compareVariants);
  }

  async shipVariant(userId: string, variantId: string): Promise<Variant> {
    return this.guard(() => {
      const target = this.variants.get(variantId);
      if (!target || target.user_id !== userId)
        throw new NotFoundError("variant not found");
      if (target.status === "failed")
        throw new ConflictError("cannot ship a failed variant");
      for (const v of this.variants.values()) {
        if (v.generation_id === target.generation_id && v.user_id === userId) {
          this.variants.set(v.id, {
            ...v,
            is_shipped: v.id === variantId,
            updated_at: nowIso(),
          });
        }
      }
      return { ...this.variants.get(variantId)! };
    });
  }

  /* ----------------------------- usage_events --------------------------- */

  async recordUsage(userId: string, input: CreateUsageEventInput): Promise<UsageEvent> {
    const e: UsageEvent = {
      id: uuid(),
      user_id: userId,
      generation_id: input.generation_id ?? null,
      variant_id: input.variant_id ?? null,
      kind: input.kind,
      provider: input.provider,
      model: input.model,
      tokens_in: input.tokens_in,
      tokens_out: input.tokens_out,
      cost_usd: input.cost_usd,
      latency_ms: input.latency_ms,
      ok: input.ok,
      error_code: input.error_code ?? null,
      created_at: nowIso(),
    };
    this.usage.set(e.id, e);
    return { ...e };
  }

  async getSpendTodayUsd(userId: string): Promise<number> {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const startIso = start.toISOString();
    let sum = 0;
    for (const e of this.usage.values()) {
      if (e.user_id === userId && e.created_at >= startIso) sum += e.cost_usd;
    }
    return Math.round(sum * 1e6) / 1e6;
  }

  async listUsage(userId: string, limit = 100): Promise<UsageEvent[]> {
    return [...this.usage.values()]
      .filter((e) => e.user_id === userId)
      .sort((a, z) => z.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((e) => ({ ...e }));
  }

  /* -------------------------------- seed -------------------------------- */

  private seed() {
    const t0 = new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString();
    this.profiles.set(DEMO_USER.id, {
      id: DEMO_USER.id,
      email: DEMO_USER.email,
      display_name: DEMO_USER.name,
      plan: "free",
      created_at: t0,
      updated_at: t0,
    });

    const brief: Brief = {
      id: uuid(),
      user_id: DEMO_USER.id,
      product: "Aster, a focus timer that blocks distracting apps",
      offer: "Free for 14 days, then $6/mo",
      audience: "Remote software engineers who lose mornings to Slack",
      brand_voice_preset: "bold",
      brand_voice_note: "Confident, a little dry. No hype words.",
      platform: "instagram",
      variant_count: 3,
      created_at: t0,
      updated_at: t0,
    };
    this.briefs.set(brief.id, brief);

    const gen: Generation = {
      id: uuid(),
      user_id: DEMO_USER.id,
      brief_id: brief.id,
      idempotency_key: uuid(),
      status: "complete",
      provider: "mock",
      model: "mock",
      requested_count: 3,
      total_cost_usd: 0.0042,
      total_latency_ms: 3120,
      error_code: null,
      error_message: null,
      created_at: t0,
      updated_at: t0,
    };
    this.generations.set(gen.id, gen);

    const seedVariants: Array<{
      slot: number;
      headline: string;
      body: string;
      scores: StoredScores;
      shipped?: boolean;
    }> = [
      {
        slot: 0,
        headline: "Your mornings, back on your side.",
        body: "Aster blocks the apps that eat your focus so you ship before noon. Free for 14 days — keep the habit, cancel anytime.",
        shipped: true,
        scores: {
          hook: { score: 86, rationale: "Reclaims a pain engineers feel daily in six plain words." },
          clarity: { score: 84, rationale: "Names the mechanism and the benefit in one read." },
          cta: { score: 74, rationale: "Clear trial offer, though the action verb is soft." },
          brand_voice: { score: 88, rationale: "Confident and dry, exactly the requested register." },
          policy: { score: 96, rationale: "No unsupported claims or restricted phrasing." },
          overall: "A sharp, on-voice hook with a legible offer; the CTA could push a touch harder.",
          flags: [],
        },
      },
      {
        slot: 1,
        headline: "Slack can wait. Your code can't.",
        body: "Aster silences the pings until your deep work is done. Try it free for two weeks.",
        scores: {
          hook: { score: 79, rationale: "A crisp contrast, if a familiar one for the audience." },
          clarity: { score: 80, rationale: "The trade-off is obvious; the product role is clear." },
          cta: { score: 62, rationale: "Trial CTA present but under-specified on next step." },
          brand_voice: { score: 82, rationale: "Punchy and confident, on-brand." },
          policy: { score: 94, rationale: "Clean; no policy risk." },
          overall: "Strong contrast hook and clean copy; the close is the weakest link.",
          flags: [],
        },
      },
      {
        slot: 2,
        headline: "Focus is a setting, not a personality.",
        body: "Aster turns off the distractions so mornings actually ship. 14 days free.",
        scores: {
          hook: { score: 71, rationale: "Clever reframe, but abstract for a scroll-stopper." },
          clarity: { score: 68, rationale: "The metaphor slightly delays the concrete benefit." },
          cta: { score: 58, rationale: "Offer stated but no action verb — weak prompt." },
          brand_voice: { score: 84, rationale: "Dry wit lands within the brief's voice." },
          policy: { score: 95, rationale: "No claims of concern." },
          overall: "A witty reframe that trades a little clarity for style; tighten the CTA.",
          flags: ["CTA is passive — no clear next action"],
        },
      },
    ];

    for (const sv of seedVariants) {
      const composite = computeComposite({
        hook: sv.scores.hook.score,
        clarity: sv.scores.clarity.score,
        cta: sv.scores.cta.score,
        brand_voice: sv.scores.brand_voice.score,
        policy: sv.scores.policy.score,
      });
      const v: Variant = {
        id: uuid(),
        user_id: DEMO_USER.id,
        generation_id: gen.id,
        slot: sv.slot,
        headline: sv.headline,
        body: sv.body,
        scores: sv.scores,
        composite_score: composite,
        score_rationale: sv.scores.overall,
        status: "scored",
        is_shipped: sv.shipped ?? false,
        cost_usd: 0.0014,
        latency_ms: 900 + sv.slot * 120,
        image_url: null,
        image_status: "none",
        error_code: null,
        error_message: null,
        created_at: t0,
        updated_at: t0,
      };
      this.variants.set(v.id, v);
    }
  }
}
