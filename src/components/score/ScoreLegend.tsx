"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { scoreBand, scoreColorVar, BAND_WORD } from "@/lib/score-color";
import type { DimView } from "@/lib/scoring/display";
import type { ScoreDimension } from "@/lib/domain/enums";

/**
 * The five-dimension legend beneath the dial. Each row carries the band color on
 * the swatch + number, the colorblind-safe band WORD, and the weight (so the user
 * sees how each dim rolls into the composite). Tapping expands the rationale plus
 * an honest linear bar (the dial's arc only approximates length).
 */
export function ScoreLegend({
  dims,
  expanded,
  onToggle,
}: {
  dims: DimView[];
  expanded: ScoreDimension | null;
  onToggle: (key: ScoreDimension) => void;
}) {
  const reduce = useReducedMotion();
  return (
    <ul className="flex flex-col gap-0.5">
      {dims.map((d) => {
        const open = expanded === d.key;
        const color = scoreColorVar(d.score);
        return (
          <li key={d.key}>
            <button
              type="button"
              onClick={() => onToggle(d.key)}
              aria-expanded={open}
              className="flex w-full items-center gap-2.5 rounded-xs px-2 py-1.5 text-left transition-colors duration-1 hover:bg-surface-2"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: color }}
                aria-hidden
              />
              <span className="w-14 shrink-0 text-sm text-ink">{d.label}</span>
              <span
                className="w-8 shrink-0 font-mono text-sm tabular-nums"
                style={{ color }}
              >
                {d.score}
              </span>
              <span className="w-12 shrink-0 text-xs text-ink-muted">
                {BAND_WORD[scoreBand(d.score)]}
              </span>
              <span className="ml-auto font-mono text-xs text-ink-faint tabular-nums">
                ×{d.weight.toFixed(2)}
              </span>
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  key="detail"
                  initial={reduce ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduce ? undefined : { height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-2 pt-0.5">
                    <div className="mb-2 h-1 w-full rounded-full bg-surface-2">
                      <div
                        className="h-1 rounded-full"
                        style={{ width: `${d.score}%`, background: color }}
                      />
                    </div>
                    <p className="select-text text-sm leading-snug text-ink-muted">
                      {d.rationale}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}
