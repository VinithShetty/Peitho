"use client";
import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import type { BriefInput } from "@/lib/validation/generate";
import { BRAND_VOICE_LABEL, PLATFORM_LABEL } from "@/lib/domain/enums";
import type { VariantView } from "@/lib/results-model";
import { useGenerateStream } from "@/hooks/useGenerateStream";
import { copyText, exportToClipboardText, type ShipExport } from "@/lib/export";
import { RunStats } from "./RunStats";
import { BatchBanner } from "./BatchBanner";
import { VariantGrid } from "./VariantGrid";
import { Button } from "@/components/ui/button";

/** Runs the generate stream for a freshly-submitted brief and renders live results. */
export function LiveRun({ brief, onNewBrief }: { brief: BriefInput; onNewBrief: () => void }) {
  const { state, start, retry, markShipped, applyRescore } = useGenerateStream();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start(brief);
  }, [brief, start]);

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
    markShipped(view.id);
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
    if (r?.ok) {
      applyRescore(view.id, {
        status: "scored",
        scores: r.scores,
        composite: r.composite,
        rationale: r.rationale,
        failReason: null,
      });
    } else {
      applyRescore(view.id, {
        status: "unscored",
        failReason: r?.error?.message ?? "Scoring failed.",
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onNewBrief}>
          <ArrowLeft size={14} /> New brief
        </Button>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <Chip>{brief.product}</Chip>
          <Chip>{PLATFORM_LABEL[brief.platform]}</Chip>
          <Chip>{BRAND_VOICE_LABEL[brief.brandVoice]}</Chip>
        </div>
      </div>

      <RunStats summary={state.summary} streaming={state.phase === "streaming"} />
      <BatchBanner phase={state.phase} summary={state.summary} error={state.error} onRetry={retry} />
      <VariantGrid views={state.variants} onShip={ship} onRescore={rescore} />
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-ink-muted">
      {children}
    </span>
  );
}
