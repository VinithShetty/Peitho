import type {
  BrandVoice,
  GenStatus,
  ImageStatus,
  Plan,
  Platform,
  Provider,
  UsageKind,
  VariantStatus,
} from "@/lib/domain/enums";
import type { StoredScores } from "@/lib/scoring/weights";

/**
 * Canonical row shapes the DataStore returns (TS mirror of the Postgres schema).
 * Money is `number` in TS (the DB numeric column is the ledger of record);
 * timestamps are ISO-8601 strings.
 */

export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  plan: Plan;
  created_at: string;
  updated_at: string;
}

export interface Brief {
  id: string;
  user_id: string;
  product: string;
  offer: string;
  audience: string;
  brand_voice_preset: BrandVoice;
  brand_voice_note: string | null;
  platform: Platform;
  variant_count: number; // 3..6
  created_at: string;
  updated_at: string;
}

export interface Generation {
  id: string;
  user_id: string;
  brief_id: string;
  idempotency_key: string;
  status: GenStatus;
  provider: Provider;
  model: string;
  requested_count: number; // 3..6
  total_cost_usd: number;
  total_latency_ms: number;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface Variant {
  id: string;
  user_id: string;
  generation_id: string;
  slot: number; // 0-based position in the batch
  headline: string | null;
  body: string | null;
  scores: StoredScores | null;
  composite_score: number | null;
  score_rationale: string | null;
  status: VariantStatus;
  is_shipped: boolean;
  cost_usd: number;
  latency_ms: number;
  image_url: string | null; // dormant (M2)
  image_status: ImageStatus; // dormant (M2)
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface UsageEvent {
  id: string;
  user_id: string;
  generation_id: string | null;
  variant_id: string | null;
  kind: UsageKind;
  provider: Provider;
  model: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
  ok: boolean;
  error_code: string | null;
  created_at: string;
}
