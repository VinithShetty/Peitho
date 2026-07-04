/**
 * One typed error envelope for every non-2xx JSON response. SSE `error` frames
 * reuse the same code/message/retryable vocabulary. Client-importable (types +
 * a plain Response builder — no server-only deps).
 */
export type PeithoErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "IDEMPOTENCY_CONFLICT"
  | "RATE_LIMITED"
  | "DAILY_CAP_EXCEEDED"
  | "COST_CAP_EXCEEDED"
  | "PROVIDER_UNAVAILABLE"
  | "TIMEOUT"
  | "CONFLICT"
  | "DB_NOT_READY"
  | "INTERNAL";

export interface ErrorEnvelope {
  ok: false;
  error: {
    code: PeithoErrorCode;
    message: string;
    retryable: boolean;
    details?: unknown;
    requestId: string;
  };
}

export const HTTP_STATUS: Record<PeithoErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 422,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  DAILY_CAP_EXCEEDED: 402,
  COST_CAP_EXCEEDED: 402,
  PROVIDER_UNAVAILABLE: 503,
  TIMEOUT: 504,
  CONFLICT: 409,
  DB_NOT_READY: 503,
  INTERNAL: 500,
};

const DEFAULT_RETRYABLE: Record<PeithoErrorCode, boolean> = {
  UNAUTHENTICATED: false,
  FORBIDDEN: false,
  NOT_FOUND: false,
  VALIDATION_ERROR: false,
  IDEMPOTENCY_CONFLICT: false,
  RATE_LIMITED: true,
  DAILY_CAP_EXCEEDED: false,
  COST_CAP_EXCEEDED: false,
  PROVIDER_UNAVAILABLE: true,
  TIMEOUT: true,
  CONFLICT: false,
  DB_NOT_READY: false,
  INTERNAL: false,
};

/**
 * True when a thrown Supabase/Postgres error means the schema isn't set up yet —
 * a missing table/function or a stale PostgREST schema cache. Used to show a
 * "run the migration" setup screen instead of a raw error.
 */
export function isSchemaSetupError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  const code = e?.code ?? "";
  const msg = String(e?.message ?? "");
  return (
    code === "PGRST205" || // table not in schema cache
    code === "PGRST202" || // function not in schema cache
    code === "42P01" || // undefined_table
    code === "42883" || // undefined_function
    /schema cache/i.test(msg) ||
    /could not find the table/i.test(msg) ||
    /relation ".*" does not exist/i.test(msg)
  );
}

export class PeithoError extends Error {
  readonly code: PeithoErrorCode;
  readonly retryable: boolean;
  readonly details?: unknown;
  readonly retryAfterSec?: number;

  constructor(
    code: PeithoErrorCode,
    message: string,
    opts: { retryable?: boolean; details?: unknown; retryAfterSec?: number } = {},
  ) {
    super(message);
    this.name = "PeithoError";
    this.code = code;
    this.retryable = opts.retryable ?? DEFAULT_RETRYABLE[code];
    this.details = opts.details;
    this.retryAfterSec = opts.retryAfterSec;
  }
}

function normalize(err: unknown): PeithoError {
  if (err instanceof PeithoError) return err;
  const name = (err as { name?: string })?.name;
  if (name === "NotFoundError")
    return new PeithoError("NOT_FOUND", "Not found.");
  if (name === "ConflictError")
    return new PeithoError("CONFLICT", (err as Error).message || "Conflict.");
  if (isSchemaSetupError(err))
    return new PeithoError(
      "DB_NOT_READY",
      "Your database isn't set up yet. Run supabase/migrations/0001_init.sql in your Supabase project — or set PEITHO_MOCK=1 to use the demo store.",
    );
  return new PeithoError("INTERNAL", "Something went wrong on our end.");
}

/** Every non-streaming handler returns errors through this. */
export function toErrorResponse(err: unknown, requestId: string): Response {
  const e = normalize(err);
  const body: ErrorEnvelope = {
    ok: false,
    error: {
      code: e.code,
      message: e.message,
      retryable: e.retryable,
      ...(e.details !== undefined ? { details: e.details } : {}),
      requestId,
    },
  };
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-request-id": requestId,
  };
  if (e.code === "RATE_LIMITED" && e.retryAfterSec != null) {
    headers["retry-after"] = String(e.retryAfterSec);
  }
  return new Response(JSON.stringify(body), {
    status: HTTP_STATUS[e.code],
    headers,
  });
}
