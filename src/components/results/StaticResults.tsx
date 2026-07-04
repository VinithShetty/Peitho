"use client";
import { useState } from "react";
import type { VariantView } from "@/lib/results-model";
import type { GenerationSummary } from "@/lib/http/sse";
import { copyText, exportToClipboardText, type ShipExport } from "@/lib/export";
import { RunStats } from "./RunStats";
import { VariantGrid } from "./VariantGrid";

/** Renders a persisted generation (permalink / history) with working ship + re-score. */
export function StaticResults({
  summary,
  initialViews,
  chips,
}: {
  summary: GenerationSummary;
  initialViews: VariantView[];
  chips: string[];
}) {
  const [views, setViews] = useState<VariantView[]>(initialViews);

  const ship = async (view: VariantView) => {
    if (!view.id) return;
    const res = await fetch(`/api/variants/${view.id}/ship`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel: "copy" }),
    });
    if (!res.ok) throw new Error("ship failed");
    const data = (await res.json()) as { export: ShipExport };
    await copyText(exportToClipboardText(data.export));
    setViews((prev) => prev.map((v) => ({ ...v, isShipped: v.id === view.id })));
  };

  const rescore = async (view: VariantView) => {
    if (!view.id) return;
    const res = await fetch("/api/score", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ variantIds: [view.id] }),
    });
    const data = await res.json().catch(() => null);
    const r = data?.results?.[0];
    setViews((prev) =>
      prev.map((v) =>
        v.id === view.id
          ? r?.ok
            ? {
                ...v,
                status: "scored",
                scores: r.scores,
                composite: r.composite,
                rationale: r.rationale,
                failReason: null,
              }
            : { ...v, status: "unscored", failReason: r?.error?.message ?? "Scoring failed." }
          : v,
      ),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((c, i) => (
          <span
            key={i}
            className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-ink-muted"
          >
            {c}
          </span>
        ))}
      </div>
      <RunStats summary={summary} streaming={false} />
      <VariantGrid views={views} onShip={ship} onRescore={rescore} />
    </div>
  );
}
