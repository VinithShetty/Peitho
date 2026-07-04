import { LLMError, type LLMErrorKind } from "./types";
import { RETRY } from "@/lib/config/constants";

export interface ReliabilityOpts {
  /** Wall-clock budget for a SINGLE attempt (each retry gets a fresh timer). */
  timeoutMs: number;
  /** Overrides RETRY.maxRetries when set (e.g. repair pass = 1). */
  maxRetries?: number;
  /** Caller's own cancellation (client disconnect). Aborts everything, no retry. */
  signal?: AbortSignal;
  onAttempt?: (info: { attempt: number; kind?: LLMErrorKind }) => void;
}

/**
 * Runs `fn(signal)` with a hard per-attempt timeout and bounded retries
 * (exponential backoff + full jitter). `fn` MUST forward the AbortSignal to fetch.
 */
export async function withReliability<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  opts: ReliabilityOpts,
): Promise<T> {
  const maxRetries = opts.maxRetries ?? RETRY.maxRetries;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const timeoutCtl = new AbortController();
    const onCallerAbort = () =>
      timeoutCtl.abort(new LLMError("aborted", "Caller aborted"));

    if (opts.signal) {
      if (opts.signal.aborted)
        throw new LLMError("aborted", "Caller aborted before start");
      opts.signal.addEventListener("abort", onCallerAbort, { once: true });
    }
    const timer = setTimeout(
      () =>
        timeoutCtl.abort(
          new LLMError("timeout", `Attempt timed out after ${opts.timeoutMs}ms`),
        ),
      opts.timeoutMs,
    );

    try {
      return await fn(timeoutCtl.signal);
    } catch (raw) {
      const err = classifyError(raw, timeoutCtl.signal);
      lastErr = err;
      opts.onAttempt?.({ attempt, kind: err.kind });

      if (err.kind === "aborted" || !err.retryable) throw err;
      if (attempt === maxRetries) throw err;

      await sleep(backoffDelayMs(attempt, err.retryAfterMs), opts.signal);
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onCallerAbort);
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new LLMError("unknown", "Retry loop exhausted");
}

/** Maps any thrown value into a typed, classified LLMError. */
export function classifyError(raw: unknown, attemptSignal: AbortSignal): LLMError {
  if (raw instanceof LLMError) return raw;

  if (isAbortError(raw)) {
    const reason = attemptSignal.reason;
    if (reason instanceof LLMError) return reason; // 'timeout' or 'aborted' set at abort()
    return new LLMError("timeout", "Aborted (timeout)");
  }

  if (raw instanceof TypeError || isNodeNetworkError(raw)) {
    return new LLMError("network", errMsg(raw), { cause: raw });
  }

  return new LLMError("unknown", errMsg(raw), { cause: raw });
}

/** Turn a non-2xx HTTP response into a classified LLMError. */
export function errorFromResponse(
  status: number,
  body: string,
  retryAfterHeader?: string | null,
): LLMError {
  const retryAfterMs = parseRetryAfter(retryAfterHeader);
  if (status === 429)
    return new LLMError("rate_limit", `HTTP 429: ${trim(body)}`, {
      status,
      retryAfterMs,
    });
  if (status >= 500)
    return new LLMError("server", `HTTP ${status}: ${trim(body)}`, {
      status,
      retryAfterMs,
    });
  if (status === 401 || status === 403)
    return new LLMError("auth", `HTTP ${status}: ${trim(body)}`, { status });
  return new LLMError("bad_request", `HTTP ${status}: ${trim(body)}`, { status });
}

/** full jitter: random(0, min(maxDelay, base·2^attempt)); respects Retry-After. */
export function backoffDelayMs(attempt: number, retryAfterMs?: number): number {
  if (retryAfterMs && retryAfterMs > 0) {
    // Honor the provider's rate-limit window (up to a higher cap than the normal
    // backoff ceiling) so a 429 actually waits it out instead of failing early.
    return Math.min(retryAfterMs, RETRY.maxRetryAfterMs);
  }
  const ceiling = Math.min(RETRY.maxDelayMs, RETRY.baseDelayMs * 2 ** attempt);
  return Math.floor(Math.random() * ceiling);
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted)
      return reject(new LLMError("aborted", "Aborted during backoff"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new LLMError("aborted", "Aborted during backoff"));
      },
      { once: true },
    );
  });
}

/* ---- helpers ---- */
function isAbortError(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    (e as { name?: string }).name === "AbortError"
  );
}
function isNodeNetworkError(e: unknown): boolean {
  const code = (e as { code?: string })?.code;
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ECONNRESET" ||
    code === "EPIPE" ||
    code === "ETIMEDOUT"
  );
}
function parseRetryAfter(h?: string | null): number | undefined {
  if (!h) return undefined;
  const secs = Number(h);
  if (Number.isFinite(secs)) return secs * 1000;
  const date = Date.parse(h);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
function trim(s: string): string {
  return s.length > 300 ? s.slice(0, 300) + "…" : s;
}
