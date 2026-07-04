"use client";
import { useCallback, useReducer, useRef } from "react";
import type { PeithoSSEEvent, GenerationSummary } from "@/lib/http/sse";
import type { Platform, BrandVoice } from "@/lib/domain/enums";
import type { BriefInput } from "@/lib/validation/generate";
import { emptyView, type VariantView } from "@/lib/results-model";

export type StreamPhase = "idle" | "streaming" | "done" | "error";

interface StreamState {
  phase: StreamPhase;
  variantCount: number;
  platform: Platform | null;
  brandVoice: BrandVoice | null;
  generationId: string | null;
  replay: boolean;
  variants: VariantView[]; // indexed by slot
  summary: GenerationSummary | null;
  error: { code: string; message: string; retryable: boolean } | null;
}

const initial: StreamState = {
  phase: "idle",
  variantCount: 0,
  platform: null,
  brandVoice: null,
  generationId: null,
  replay: false,
  variants: [],
  summary: null,
  error: null,
};

type Action =
  | { t: "start"; count: number }
  | { t: "event"; ev: PeithoSSEEvent }
  | { t: "netfail"; message: string }
  | { t: "shipped"; variantId: string }
  | { t: "rescored"; variantId: string; view: Partial<VariantView> };

function updateBy(
  variants: VariantView[],
  match: (v: VariantView) => boolean,
  patch: Partial<VariantView>,
): VariantView[] {
  return variants.map((v) => (match(v) ? { ...v, ...patch } : v));
}

function reducer(state: StreamState, action: Action): StreamState {
  switch (action.t) {
    case "start":
      return {
        ...initial,
        phase: "streaming",
        variantCount: action.count,
        variants: Array.from({ length: action.count }, (_, i) => emptyView(i)),
      };
    case "netfail":
      return {
        ...state,
        phase: "error",
        error: { code: "PROVIDER_UNAVAILABLE", message: action.message, retryable: true },
      };
    case "shipped":
      return {
        ...state,
        variants: state.variants.map((v) => ({
          ...v,
          isShipped: v.id === action.variantId,
        })),
      };
    case "rescored":
      return {
        ...state,
        variants: updateBy(state.variants, (v) => v.id === action.variantId, action.view),
      };
    case "event": {
      const ev = action.ev;
      switch (ev.type) {
        case "generation_started":
          return {
            ...state,
            phase: "streaming",
            variantCount: ev.variantCount,
            platform: ev.platform,
            brandVoice: ev.brandVoice,
            generationId: ev.generationId,
            replay: ev.replay,
            variants:
              state.variants.length === ev.variantCount
                ? state.variants
                : Array.from({ length: ev.variantCount }, (_, i) => emptyView(i)),
          };
        case "variant_generated":
          return {
            ...state,
            variants: updateBy(
              state.variants,
              (v) => v.slot === ev.variant.slot,
              {
                id: ev.variant.id,
                slot: ev.variant.slot,
                headline: ev.variant.headline,
                body: ev.variant.body,
                status: "generated",
                isShipped: ev.variant.is_shipped,
              },
            ),
          };
        case "variant_failed":
          return {
            ...state,
            variants: updateBy(state.variants, (v) => v.slot === ev.slot, {
              id: ev.variantId,
              status: "failed",
              failReason: ev.reason,
            }),
          };
        case "variant_scored":
          return {
            ...state,
            variants: updateBy(state.variants, (v) => v.id === ev.variantId, {
              status: "scored",
              scores: ev.scores,
              composite: ev.composite,
              rationale: ev.rationale,
              repaired: ev.repaired,
            }),
          };
        case "variant_unscored":
          return {
            ...state,
            variants: updateBy(state.variants, (v) => v.id === ev.variantId, {
              status: "unscored",
              failReason: ev.reason,
            }),
          };
        case "done":
          return { ...state, phase: "done", summary: ev.summary };
        case "error":
          return {
            ...state,
            phase: "error",
            error: { code: ev.code, message: ev.message, retryable: ev.retryable },
          };
        default:
          return state;
      }
    }
    default:
      return state;
  }
}

/** Drives /api/generate over fetch+ReadableStream (POST body means no EventSource).
 *  A stable idempotency key per submit means a retry can't double-bill. */
export function useGenerateStream() {
  const [state, dispatch] = useReducer(reducer, initial);
  const abortRef = useRef<AbortController | null>(null);
  const lastBriefRef = useRef<BriefInput | null>(null);
  const keyRef = useRef<string | null>(null);

  const run = useCallback(async (brief: BriefInput, idempotencyKey: string) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    dispatch({ t: "start", count: brief.variantCount });

    let res: Response;
    try {
      res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ idempotencyKey, brief }),
        signal: ac.signal,
      });
    } catch {
      if (!ac.signal.aborted) dispatch({ t: "netfail", message: "Couldn't reach the server." });
      return;
    }

    if (!res.ok && res.headers.get("content-type")?.includes("application/json")) {
      const env = await res.json().catch(() => null);
      dispatch({
        t: "event",
        ev: {
          type: "error",
          code: env?.error?.code ?? "INTERNAL",
          message: env?.error?.message ?? "Generation failed.",
          retryable: env?.error?.retryable ?? false,
          requestId: env?.error?.requestId ?? "",
        },
      });
      return;
    }
    if (!res.body) {
      dispatch({ t: "netfail", message: "No stream returned." });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sep: number;
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const frame = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          if (frame.startsWith(":")) continue; // heartbeat comment
          const line = frame.startsWith("data:") ? frame.slice(5).trim() : frame.trim();
          if (!line) continue;
          try {
            dispatch({ t: "event", ev: JSON.parse(line) as PeithoSSEEvent });
          } catch {
            /* ignore a malformed frame */
          }
        }
      }
    } catch {
      if (!ac.signal.aborted) dispatch({ t: "netfail", message: "The stream was interrupted." });
    }
  }, []);

  const start = useCallback(
    (brief: BriefInput) => {
      lastBriefRef.current = brief;
      keyRef.current = crypto.randomUUID();
      void run(brief, keyRef.current);
    },
    [run],
  );

  const retry = useCallback(() => {
    // Reuse the SAME idempotency key so a retry replays rather than re-bills.
    if (lastBriefRef.current && keyRef.current) {
      void run(lastBriefRef.current, keyRef.current);
    }
  }, [run]);

  const markShipped = useCallback((variantId: string) => {
    dispatch({ t: "shipped", variantId });
  }, []);

  const applyRescore = useCallback((variantId: string, view: Partial<VariantView>) => {
    dispatch({ t: "rescored", variantId, view });
  }, []);

  return { state, start, retry, markShipped, applyRescore };
}
