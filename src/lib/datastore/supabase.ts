import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Brief,
  Generation,
  Profile,
  UsageEvent,
  Variant,
} from "@/lib/domain/types";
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

/** numeric columns arrive as strings over the wire — coerce to number. */
function num(x: unknown): number {
  return typeof x === "string" ? Number(x) : (x as number);
}
function toVariant(r: Record<string, unknown>): Variant {
  return {
    ...(r as unknown as Variant),
    composite_score: r.composite_score == null ? null : num(r.composite_score),
    cost_usd: num(r.cost_usd),
    latency_ms: num(r.latency_ms),
  };
}
function toGeneration(r: Record<string, unknown>): Generation {
  return {
    ...(r as unknown as Generation),
    total_cost_usd: num(r.total_cost_usd),
    total_latency_ms: num(r.total_latency_ms),
  };
}

/**
 * Live store. Wraps a PER-REQUEST Supabase client built from the caller's JWT so
 * every query runs under that user's RLS. Belt-and-suspenders: each method also
 * filters `user_id`. A fresh instance per request — never cache across requests.
 */
export class SupabaseDataStore implements DataStore {
  constructor(private db: SupabaseClient) {}

  async getProfile(userId: string): Promise<Profile> {
    const { data, error } = await this.db
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("profile not found");
    return data as Profile;
  }

  async ensureProfile(
    userId: string,
    email: string | null = null,
    name: string | null = null,
  ): Promise<Profile> {
    const { data, error } = await this.db
      .from("profiles")
      .upsert(
        { id: userId, email, display_name: name },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (data) return data as Profile;
    return this.getProfile(userId);
  }

  async createBrief(userId: string, input: CreateBriefInput): Promise<Brief> {
    const { data, error } = await this.db
      .from("briefs")
      .insert({ user_id: userId, ...input, brand_voice_note: input.brand_voice_note ?? null })
      .select("*")
      .single();
    if (error) throw error;
    return data as Brief;
  }

  async getBrief(userId: string, briefId: string): Promise<Brief> {
    const { data, error } = await this.db
      .from("briefs")
      .select("*")
      .eq("id", briefId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("brief not found");
    return data as Brief;
  }

  async listBriefs(userId: string, limit = 50): Promise<Brief[]> {
    const { data, error } = await this.db
      .from("briefs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as Brief[];
  }

  async createGeneration(
    userId: string,
    input: CreateGenerationInput,
  ): Promise<{ generation: Generation; deduped: boolean }> {
    const { data, error } = await this.db
      .from("generations")
      .insert({
        user_id: userId,
        brief_id: input.brief_id,
        idempotency_key: input.idempotency_key,
        provider: input.provider,
        model: input.model,
        requested_count: input.requested_count,
        status: input.status ?? "pending",
      })
      .select("*")
      .single();

    if (error) {
      if ((error as { code?: string }).code === "23505") {
        const existing = await this.db
          .from("generations")
          .select("*")
          .eq("user_id", userId)
          .eq("idempotency_key", input.idempotency_key)
          .single();
        if (existing.error) throw existing.error;
        return { generation: toGeneration(existing.data), deduped: true };
      }
      throw error;
    }
    return { generation: toGeneration(data), deduped: false };
  }

  async getGeneration(userId: string, generationId: string): Promise<Generation> {
    const { data, error } = await this.db
      .from("generations")
      .select("*")
      .eq("id", generationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("generation not found");
    return toGeneration(data);
  }

  async findGenerationByKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<Generation | null> {
    const { data, error } = await this.db
      .from("generations")
      .select("*")
      .eq("user_id", userId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (error) throw error;
    return data ? toGeneration(data) : null;
  }

  async updateGeneration(
    userId: string,
    generationId: string,
    patch: GenerationPatch,
  ): Promise<Generation> {
    const { data, error } = await this.db
      .from("generations")
      .update(patch)
      .eq("id", generationId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("generation not found");
    return toGeneration(data);
  }

  async listGenerations(
    userId: string,
    opts: { limit?: number; briefId?: string } = {},
  ): Promise<Generation[]> {
    let q = this.db
      .from("generations")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(opts.limit ?? 50);
    if (opts.briefId) q = q.eq("brief_id", opts.briefId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map(toGeneration);
  }

  async createVariant(userId: string, input: CreateVariantInput): Promise<Variant> {
    const { data, error } = await this.db
      .from("variants")
      .insert({
        user_id: userId,
        generation_id: input.generation_id,
        slot: input.slot,
        headline: input.headline ?? null,
        body: input.body ?? null,
        status: input.status ?? "generated",
      })
      .select("*")
      .single();
    if (error) throw error;
    return toVariant(data);
  }

  async getVariant(userId: string, variantId: string): Promise<Variant> {
    const { data, error } = await this.db
      .from("variants")
      .select("*")
      .eq("id", variantId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("variant not found");
    return toVariant(data);
  }

  async updateVariant(
    userId: string,
    variantId: string,
    patch: VariantPatch,
  ): Promise<Variant> {
    const { data, error } = await this.db
      .from("variants")
      .update(patch)
      .eq("id", variantId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("variant not found");
    return toVariant(data);
  }

  async listVariantsByGeneration(
    userId: string,
    generationId: string,
  ): Promise<Variant[]> {
    const { data, error } = await this.db
      .from("variants")
      .select("*")
      .eq("user_id", userId)
      .eq("generation_id", generationId);
    if (error) throw error;
    return (data ?? []).map(toVariant).sort(compareVariants);
  }

  async shipVariant(userId: string, variantId: string): Promise<Variant> {
    const target = await this.getVariant(userId, variantId); // ownership + existence
    if (target.status === "failed")
      throw new ConflictError("cannot ship a failed variant");
    // Atomic single-winner via a DB function (one UPDATE) — two separate
    // statements could interleave under concurrent ships and leave two winners.
    const { error } = await this.db.rpc("ship_variant", { p_variant: variantId });
    if (error) throw error;
    return this.getVariant(userId, variantId);
  }

  async recordUsage(userId: string, input: CreateUsageEventInput): Promise<UsageEvent> {
    const { data, error } = await this.db
      .from("usage_events")
      .insert({ user_id: userId, ...input })
      .select("*")
      .single();
    if (error) throw error;
    return { ...(data as UsageEvent), cost_usd: num((data as Record<string, unknown>).cost_usd) };
  }

  async getSpendTodayUsd(userId: string): Promise<number> {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const { data, error } = await this.db
      .from("usage_events")
      .select("cost_usd")
      .eq("user_id", userId)
      .gte("created_at", start.toISOString());
    if (error) throw error;
    return (data ?? []).reduce((s, r) => s + num((r as Record<string, unknown>).cost_usd), 0);
  }

  async listUsage(userId: string, limit = 100): Promise<UsageEvent[]> {
    const { data, error } = await this.db
      .from("usage_events")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((r) => ({
      ...(r as UsageEvent),
      cost_usd: num((r as Record<string, unknown>).cost_usd),
    }));
  }
}
