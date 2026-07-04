import "server-only";
import { sseFrame, type PeithoSSEEvent } from "./sse";
import { PeithoError } from "./errors";

export const SSE_HEADERS: Record<string, string> = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

/**
 * Build an SSE Response. `run` receives an `emit` that enqueues one frame, and
 * the request's abort signal (client disconnect). If `run` throws, we emit one
 * `error` frame then a terminal `done{failed}` so the client always sees exactly
 * one terminal frame, then close. Once the stream is open we never change status.
 */
export function sseResponse(
  requestId: string,
  generationIdHint: string | null,
  run: (emit: (ev: PeithoSSEEvent) => void, signal: AbortSignal) => Promise<void>,
  signal: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (ev: PeithoSSEEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(sseFrame(ev)));
      };
      try {
        await run(emit, signal);
      } catch (err) {
        if (!signal.aborted) {
          const e = err instanceof PeithoError ? err : null;
          emit({
            type: "error",
            code: e?.code ?? "INTERNAL",
            message: e?.message ?? "The run failed unexpectedly.",
            retryable: e?.retryable ?? false,
            requestId,
          });
          emit({
            type: "done",
            generationId: generationIdHint ?? "",
            status: "failed",
            summary: {
              total: 0,
              generated: 0,
              scored: 0,
              failed: 0,
              unscored: 0,
              bestVariantId: null,
              actualCostUsd: 0,
              latencyMs: 0,
              model: "",
            },
            completedAt: new Date().toISOString(),
          });
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}
