"use client";
import { Activity, Clock, DollarSign, Cpu } from "lucide-react";
import type { GenerationSummary } from "@/lib/http/sse";
import { formatLatency, formatUsd } from "@/lib/utils";

/** The cost/latency panel — makes the reliability + cost engineering visible.
 *  Shows the two-pass architecture (generate then independently score). */
export function RunStats({
  summary,
  streaming,
}: {
  summary: GenerationSummary | null;
  streaming: boolean;
}) {
  const model = summary?.model || "…";
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-border bg-surface px-4 py-2.5 text-sm">
      <span className="flex items-center gap-1.5 text-ink-muted">
        <Activity size={14} className="text-ink-faint" />
        <span className="text-ink">
          {summary ? `${summary.scored}/${summary.total} scored` : streaming ? "running…" : "—"}
        </span>
      </span>
      <Stat icon={<DollarSign size={14} />} label="cost">
        {summary ? formatUsd(summary.actualCostUsd) : "—"}
      </Stat>
      <Stat icon={<Clock size={14} />} label="latency">
        {summary ? formatLatency(summary.latencyMs) : "—"}
      </Stat>
      <Stat icon={<Cpu size={14} />} label="model">
        <span className="font-mono">{model}</span>
      </Stat>
      <span className="ml-auto hidden text-xs text-ink-faint sm:block">
        generate → independent score pass
      </span>
    </div>
  );
}

function Stat({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5 text-ink-muted">
      <span className="text-ink-faint">{icon}</span>
      <span className="text-xs uppercase tracking-wide text-ink-faint">{label}</span>
      <span className="font-mono tabular-nums text-ink">{children}</span>
    </span>
  );
}
