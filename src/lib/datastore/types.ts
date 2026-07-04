import type {
  BrandVoice,
  GenStatus,
  ImageStatus,
  Platform,
  Provider,
  UsageKind,
  VariantStatus,
} from "@/lib/domain/enums";
import type {
  Brief,
  Generation,
  Profile,
  UsageEvent,
  Variant,
} from "@/lib/domain/types";
import type { StoredScores } from "@/lib/scoring/weights";

export interface CreateBriefInput {
  product: string;
  offer: string;
  audience: string;
  brand_voice_preset: BrandVoice;
  brand_voice_note?: string | null;
  platform: Platform;
  variant_count: number;
}

export interface CreateGenerationInput {
  brief_id: string;
  idempotency_key: string;
  provider: Provider;
  model: string;
  requested_count: number;
  status?: GenStatus;
}

export type GenerationPatch = Partial<
  Pick<
    Generation,
    | "status"
    | "model"
    | "total_cost_usd"
    | "total_latency_ms"
    | "error_code"
    | "error_message"
  >
>;

export interface CreateVariantInput {
  generation_id: string;
  slot: number;
  headline?: string | null;
  body?: string | null;
  status?: VariantStatus;
}

export type VariantPatch = Partial<{
  headline: string | null;
  body: string | null;
  scores: StoredScores | null;
  composite_score: number | null;
  score_rationale: string | null;
  status: VariantStatus;
  is_shipped: boolean;
  cost_usd: number;
  latency_ms: number;
  image_url: string | null;
  image_status: ImageStatus;
  error_code: string | null;
  error_message: string | null;
}>;

export interface CreateUsageEventInput {
  generation_id?: string | null;
  variant_id?: string | null;
  kind: UsageKind;
  provider: Provider;
  model: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
  ok: boolean;
  error_code?: string | null;
}

/**
 * The seam the whole app depends on. Two implementations satisfy it identically
 * (Supabase-live and in-memory-mock). Every method takes an explicit `userId`:
 * in live mode redundant with RLS (defense in depth), in mock mode it IS the
 * isolation. App code never imports Supabase or the mock directly.
 */
export interface DataStore {
  getProfile(userId: string): Promise<Profile>;
  ensureProfile(userId: string, email?: string | null, name?: string | null): Promise<Profile>;

  createBrief(userId: string, input: CreateBriefInput): Promise<Brief>;
  getBrief(userId: string, briefId: string): Promise<Brief>;
  listBriefs(userId: string, limit?: number): Promise<Brief[]>;

  /** Idempotent create. On (user_id, idempotency_key) collision returns the
   *  EXISTING generation with `deduped: true` — a double-submit never re-bills. */
  createGeneration(
    userId: string,
    input: CreateGenerationInput,
  ): Promise<{ generation: Generation; deduped: boolean }>;
  getGeneration(userId: string, generationId: string): Promise<Generation>;
  /** Idempotency lookup — the existing generation for (user, key), or null. */
  findGenerationByKey(userId: string, idempotencyKey: string): Promise<Generation | null>;
  updateGeneration(
    userId: string,
    generationId: string,
    patch: GenerationPatch,
  ): Promise<Generation>;
  listGenerations(
    userId: string,
    opts?: { limit?: number; briefId?: string },
  ): Promise<Generation[]>;

  createVariant(userId: string, input: CreateVariantInput): Promise<Variant>;
  getVariant(userId: string, variantId: string): Promise<Variant>;
  updateVariant(userId: string, variantId: string, patch: VariantPatch): Promise<Variant>;
  /** Returns variants ranked best-first (composite desc, nulls last). */
  listVariantsByGeneration(userId: string, generationId: string): Promise<Variant[]>;
  /** Set is_shipped=true on one variant, false on its siblings (single winner). */
  shipVariant(userId: string, variantId: string): Promise<Variant>;

  recordUsage(userId: string, input: CreateUsageEventInput): Promise<UsageEvent>;
  /** Sum cost_usd for the user since UTC midnight — the daily-cap denominator. */
  getSpendTodayUsd(userId: string): Promise<number>;
  listUsage(userId: string, limit?: number): Promise<UsageEvent[]>;
}

export class NotFoundError extends Error {
  constructor(msg = "Not found") {
    super(msg);
    this.name = "NotFoundError";
  }
}
export class ConflictError extends Error {
  constructor(msg = "Conflict") {
    super(msg);
    this.name = "ConflictError";
  }
}
