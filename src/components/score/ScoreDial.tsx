"use client";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { scoreBand, scoreColorVar } from "@/lib/score-color";
import type { DimView } from "@/lib/scoring/display";

export type DialState = "scored" | "unscored" | "failed";

const R = 64;
const CX = 80;
const CY = 80;
const SW = 12;
const GAP_DEG = 6;
const C = 2 * Math.PI * R;
const SEG_DEG = (360 - GAP_DEG * 5) / 5; // 66
const SEG_LEN = C * (SEG_DEG / 360);

/**
 * The signature moment. A single circular dial: the composite is the hero
 * (center, big mono numeral, banded color); five concentric-arc segments show the
 * dimension breakdown in fixed rubric order. Chosen over a radar (radar area
 * scales with the square of values and visually lies) and over flat bars (no
 * hero). One component renders all three states, so it doubles as the skeleton
 * and empty-state graphic.
 */
export function ScoreDial({
  composite,
  dims,
  size = 160,
  state = "scored",
  onDimTap,
}: {
  composite: number;
  dims: DimView[];
  size?: number;
  state?: DialState;
  onDimTap?: (key: DimView["key"]) => void;
}) {
  const reduce = useReducedMotion();
  const animate = !reduce && state === "scored";
  const [shown, setShown] = useState(0);

  useEffect(() => {
    // Only run the count-up when animating; setState happens ONLY inside the
    // rAF callback, never synchronously in the effect body. When not animating,
    // we render `composite` directly (see `displayed`), so no state update is needed.
    if (!animate) return;
    let raf = 0;
    const t0 = performance.now();
    const D = 420;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / D);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(composite * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, composite]);

  const displayed = animate ? shown : composite;
  const centerFontSize = size * 0.25;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 160"
      role="img"
      aria-label={
        state === "scored"
          ? `Composite score ${composite} of 100, ${scoreBand(composite)}`
          : state === "unscored"
            ? "Unscored"
            : "Scoring failed"
      }
    >
      {/* empty grooves — always drawn (the skeleton dial) */}
      {DIM_INDEX.map((i) => {
        const rot = -90 + i * (SEG_DEG + GAP_DEG);
        return (
          <circle
            key={`g-${i}`}
            cx={CX}
            cy={CY}
            r={R}
            fill="none"
            stroke="var(--border)"
            strokeWidth={SW}
            strokeLinecap="round"
            strokeDasharray={`${SEG_LEN} ${C - SEG_LEN}`}
            transform={`rotate(${rot} ${CX} ${CY})`}
            opacity={0.6}
          />
        );
      })}

      {/* filled arcs (only when scored) */}
      {state === "scored" &&
        dims.map((d, i) => {
          const rot = -90 + i * (SEG_DEG + GAP_DEG);
          const fill = SEG_LEN * (Math.max(0, Math.min(100, d.score)) / 100);
          return (
            <motion.circle
              key={`f-${d.key}`}
              cx={CX}
              cy={CY}
              r={R}
              fill="none"
              stroke={scoreColorVar(d.score)}
              strokeWidth={SW}
              strokeLinecap="round"
              transform={`rotate(${rot} ${CX} ${CY})`}
              initial={reduce ? false : { strokeDasharray: `0 ${C}` }}
              animate={{ strokeDasharray: `${fill} ${C - fill}` }}
              transition={{
                duration: reduce ? 0 : 0.42,
                ease: [0.22, 1, 0.36, 1],
                delay: reduce ? 0 : i * 0.06,
              }}
              style={{ cursor: onDimTap ? "pointer" : "default" }}
              onClick={() => onDimTap?.(d.key)}
            />
          );
        })}

      <text
        x={CX}
        y={CY - 2}
        textAnchor="middle"
        dominantBaseline="central"
        className="font-mono"
        style={{ fontSize: centerFontSize, fontWeight: 600, letterSpacing: "-0.03em" }}
        fill={state === "scored" ? scoreColorVar(composite) : "var(--score-none)"}
      >
        {state === "scored" ? displayed : "—"}
      </text>
      <text
        x={CX}
        y={CY + centerFontSize * 0.62}
        textAnchor="middle"
        className="font-sans"
        style={{ fontSize: size * 0.062, letterSpacing: "0.08em", fontWeight: 600 }}
        fill="var(--ink-faint)"
      >
        {state === "scored" ? "/ 100" : state === "unscored" ? "UNSCORED" : "FAILED"}
      </text>
    </svg>
  );
}

const DIM_INDEX = [0, 1, 2, 3, 4];
