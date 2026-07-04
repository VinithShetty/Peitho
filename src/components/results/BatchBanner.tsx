"use client";
import { AlertTriangle, Ban } from "lucide-react";
import type { GenerationSummary } from "@/lib/http/sse";
import type { StreamPhase } from "@/hooks/useGenerateStream";
import { Button } from "@/components/ui/button";

/** Batch-level state in Peitho's voice: factual, never alarmed, always with the
 *  next action. Renders only for partial / failed / error outcomes. */
export function BatchBanner({
  phase,
  summary,
  error,
  onRetry,
}: {
  phase: StreamPhase;
  summary: GenerationSummary | null;
  error: { code: string; message: string; retryable: boolean } | null;
  onRetry: () => void;
}) {
  if (phase === "error" && error) {
    return (
      <Banner icon={<Ban size={16} />}>
        <span className="text-ink">{error.message}</span>
        {error.retryable && (
          <Button size="sm" variant="secondary" onClick={onRetry} className="ml-auto">
            Try again
          </Button>
        )}
      </Banner>
    );
  }

  if (phase === "done" && summary) {
    const stragglers = summary.failed + summary.unscored;
    if (summary.generated === 0) {
      return (
        <Banner icon={<Ban size={16} />}>
          <span className="text-ink">Nothing generated this run. Nothing was charged.</span>
          <Button size="sm" variant="secondary" onClick={onRetry} className="ml-auto">
            Try again
          </Button>
        </Banner>
      );
    }
    if (stragglers > 0) {
      return (
        <Banner icon={<AlertTriangle size={16} />}>
          <span className="text-ink-muted">
            {summary.scored} of {summary.total} scored.{" "}
            {summary.failed > 0 && `${summary.failed} didn't generate. `}
            {summary.unscored > 0 && `${summary.unscored} couldn't be scored. `}
            The rest are fine.
          </span>
        </Banner>
      );
    }
  }
  return null;
}

function Banner({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex items-center gap-2.5 rounded-md border border-border bg-surface px-4 py-2.5 text-sm"
      style={{ borderLeft: `3px solid var(--score-warn)` }}
      role="status"
    >
      <span className="text-score-warn">{icon}</span>
      {children}
    </div>
  );
}
