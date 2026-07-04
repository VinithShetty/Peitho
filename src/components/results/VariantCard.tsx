"use client";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Copy, RotateCw, Send, Flag } from "lucide-react";
import type { VariantView } from "@/lib/results-model";
import type { ScoreDimension } from "@/lib/domain/enums";
import { toDimViews } from "@/lib/scoring/display";
import { ScoreDial } from "@/components/score/ScoreDial";
import { ScoreLegend } from "@/components/score/ScoreLegend";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface VariantCardProps {
  view: VariantView;
  rank: number | null;
  featured?: boolean;
  interactive?: boolean;
  className?: string;
  onShip?: (view: VariantView) => Promise<void>;
  onRescore?: (view: VariantView) => Promise<void>;
}

export function VariantCard({
  view,
  rank,
  featured = false,
  interactive = true,
  className,
  onShip,
  onRescore,
}: VariantCardProps) {
  const reduce = useReducedMotion();
  const [expanded, setExpanded] = useState<ScoreDimension | null>(null);
  const dims = view.scores ? toDimViews(view.scores) : [];
  const dialState =
    view.status === "failed" ? "failed" : view.status === "scored" ? "scored" : "unscored";

  return (
    <motion.article
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative flex flex-col rounded-md border bg-surface p-5 shadow-1",
        featured ? "border-accent" : "border-border",
        view.isShipped && "before:absolute before:inset-y-4 before:-left-px before:w-0.5 before:rounded-full before:bg-score-good",
        className,
      )}
    >
      {/* header */}
      <div className="mb-3 flex items-center gap-2">
        {featured ? (
          <span className="text-label uppercase tracking-wider text-accent">Top pick</span>
        ) : rank != null ? (
          <span className="font-mono text-sm text-ink-faint tabular-nums">#{rank}</span>
        ) : (
          <span className="font-mono text-sm text-ink-faint">—</span>
        )}
        {view.isShipped && (
          <span className="flex items-center gap-1 text-xs text-score-good">
            <Check size={12} /> shipped
          </span>
        )}
        {view.repaired && (
          <span
            className="ml-auto rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-faint"
            title="The score JSON was recovered by one repair pass"
          >
            repaired
          </span>
        )}
      </div>

      <div
        className={cn(
          "flex gap-5",
          featured ? "flex-col md:flex-row md:items-start" : "flex-col items-center",
        )}
      >
        {/* dial */}
        <div className={cn("shrink-0", featured ? "self-center md:self-start" : "self-center")}>
          {view.status === "skeleton" ? (
            <SkeletonDial size={featured ? 176 : 148} />
          ) : (
            <ScoreDial
              composite={view.composite ?? 0}
              dims={dims}
              size={featured ? 176 : 148}
              state={dialState}
              onDimTap={dims.length ? (k) => setExpanded((c) => (c === k ? null : k)) : undefined}
            />
          )}
        </div>

        {/* content */}
        <div className={cn("min-w-0 flex-1", featured ? "" : "w-full text-center md:text-left")}>
          {view.status === "skeleton" ? (
            <SkeletonCopy />
          ) : view.status === "failed" ? (
            <FailedCopy reason={view.failReason} />
          ) : (
            <>
              <h3 className="text-h3 text-ink text-pretty">{view.headline}</h3>
              <p className="mt-1.5 text-body text-ink-muted text-pretty">{view.body}</p>

              {view.status === "unscored" && (
                <p className="mt-3 text-sm text-ink-faint">
                  {view.failReason ?? "Not scored yet."} You can still ship it — it just
                  isn&apos;t measured.
                </p>
              )}

              {dims.length > 0 && (
                <div className={cn("mt-4", featured ? "" : "text-left")}>
                  <ScoreLegend dims={dims} expanded={expanded} onToggle={(k) => setExpanded((c) => (c === k ? null : k))} />
                  <FlagRow scores={view.scores!.flags} />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* actions */}
      {view.status !== "skeleton" && view.status !== "failed" && interactive && (
        <Actions
          view={view}
          featured={featured}
          onShip={onShip}
          onRescore={onRescore}
        />
      )}
    </motion.article>
  );
}

function Actions({
  view,
  featured,
  onShip,
  onRescore,
}: {
  view: VariantView;
  featured: boolean;
  onShip?: (v: VariantView) => Promise<void>;
  onRescore?: (v: VariantView) => Promise<void>;
}) {
  // "Shipped" is derived from the prop (source of truth) so that when a SIBLING
  // is shipped — which flips this variant's is_shipped to false — the footer
  // updates in lockstep with the header badge. Only the in-flight state is local.
  const [shipping, setShipping] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const shipped = view.isShipped;

  const ship = async () => {
    if (!onShip) return;
    setShipping(true);
    try {
      await onShip(view);
    } finally {
      setShipping(false);
    }
  };

  const rescore = async () => {
    if (!onRescore) return;
    setRescoring(true);
    try {
      await onRescore(view);
    } finally {
      setRescoring(false);
    }
  };

  return (
    <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
      {view.status === "unscored" && (
        <Button variant="secondary" size="sm" onClick={rescore} disabled={rescoring}>
          <RotateCw size={14} className={rescoring ? "animate-spin" : undefined} />
          {rescoring ? "Scoring…" : "Score again"}
        </Button>
      )}

      {shipped ? (
        <div className="ml-auto flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm text-score-good">
            <Check size={15} /> Shipped
          </span>
          <Button variant="ghost" size="sm" onClick={ship} disabled={shipping}>
            <Copy size={14} /> Copy again
          </Button>
        </div>
      ) : (
        <Button
          variant={featured ? "primary" : "secondary"}
          size="sm"
          onClick={ship}
          disabled={shipping}
          className={featured ? "" : "ml-auto"}
        >
          <Send size={14} />
          {shipping ? "Shipping…" : "Ship this one"}
        </Button>
      )}
    </div>
  );
}

function FlagRow({ scores }: { scores: string[] }) {
  if (!scores.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {scores.map((f, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-muted"
        >
          <Flag size={11} className="text-score-warn" />
          {f}
        </span>
      ))}
    </div>
  );
}

function FailedCopy({ reason }: { reason: string | null }) {
  return (
    <div>
      <h3 className="text-h3 text-ink-muted">This variant didn&apos;t generate</h3>
      <p className="mt-1.5 text-sm text-ink-faint">
        {reason ?? "The model returned unusable output twice."} The others are fine.
      </p>
    </div>
  );
}

function SkeletonDial({ size }: { size: number }) {
  return (
    <div
      className="peitho-skeleton rounded-full"
      style={{ width: size, height: size, borderRadius: "9999px" }}
      aria-hidden
    />
  );
}

function SkeletonCopy() {
  return (
    <div className="w-full space-y-2" aria-hidden>
      <div className="peitho-skeleton h-4 w-3/4 rounded-sm" />
      <div className="peitho-skeleton h-3 w-full rounded-sm" />
      <div className="peitho-skeleton h-3 w-5/6 rounded-sm" />
    </div>
  );
}
