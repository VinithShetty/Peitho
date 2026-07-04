import "server-only";
import { RATE_LIMIT } from "@/lib/config/constants";
import { PeithoError } from "@/lib/http/errors";

type Bucket = keyof typeof RATE_LIMIT;

/**
 * Per-user fixed-window rate limiter. In-process Map — sufficient for M1 and the
 * mock demo. NOTE: on a multi-instance serverless deploy this is per-instance,
 * not global; the spend cap (backed by usage_events) is the authoritative cost
 * guard. A distributed limiter (Upstash/Redis) is the drop-in for production.
 */
const windows = new Map<string, { count: number; resetAt: number }>();

export function assertWithinRateLimit(userId: string, bucket: Bucket): void {
  const { points, windowSec } = RATE_LIMIT[bucket];
  const now = Date.now();
  const key = `${userId}:${bucket}`;
  const w = windows.get(key);

  if (!w || now >= w.resetAt) {
    windows.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return;
  }
  if (w.count >= points) {
    const retryAfterSec = Math.max(1, Math.ceil((w.resetAt - now) / 1000));
    throw new PeithoError(
      "RATE_LIMITED",
      "You're going a little fast — give it a moment.",
      { retryAfterSec },
    );
  }
  w.count += 1;
}
