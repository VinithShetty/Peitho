import type { GenStatus, Platform, BrandVoice } from "@/lib/domain/enums";
import type { Variant } from "@/lib/domain/types";
import type { StoredScores } from "@/lib/scoring/weights";
import type { PeithoErrorCode } from "./errors";

/** Batch outcome summary carried on the terminal `done` frame. */
export interface GenerationSummary {
  total: number;
  generated: number;
  scored: number;
  failed: number; // generation failed
  unscored: number; // generated but scoring failed
  bestVariantId: string | null;
  actualCostUsd: number;
  latencyMs: number;
  model: string;
}

/**
 * The SSE event union for /api/generate — the single source of truth shared by
 * the server (emit) and the client hook (parse). We discriminate on the JSON
 * `type` (no SSE `event:` field), which keeps the client union simple.
 */
export type PeithoSSEEvent =
  | {
      type: "generation_started";
      generationId: string;
      briefId: string;
      requestId: string;
      variantCount: number;
      platform: Platform;
      brandVoice: BrandVoice;
      replay: boolean;
      startedAt: string;
    }
  | { type: "variant_generated"; variant: Variant }
  | {
      type: "variant_failed";
      variantId: string | null;
      slot: number;
      reason: string;
      code: "PARSE_FAILED" | "PROVIDER_UNAVAILABLE" | "TIMEOUT";
    }
  | {
      type: "variant_scored";
      variantId: string;
      scores: StoredScores;
      composite: number;
      rationale: string;
      repaired: boolean;
    }
  | {
      type: "variant_unscored";
      variantId: string;
      reason: string;
      code: "PARSE_FAILED" | "PROVIDER_UNAVAILABLE" | "TIMEOUT";
    }
  | {
      type: "done";
      generationId: string;
      status: GenStatus;
      summary: GenerationSummary;
      completedAt: string;
    }
  | {
      type: "error";
      code: PeithoErrorCode;
      message: string;
      retryable: boolean;
      requestId: string;
    }
  | { type: "ping" };

export function sseFrame(ev: PeithoSSEEvent): string {
  return `data: ${JSON.stringify(ev)}\n\n`;
}

export function sseComment(text = ""): string {
  return `: ${text}\n\n`;
}
