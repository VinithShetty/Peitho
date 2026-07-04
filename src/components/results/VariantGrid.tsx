"use client";
import { LayoutGroup } from "framer-motion";
import { compareViews, type VariantView } from "@/lib/results-model";
import { VariantCard } from "./VariantCard";

/** Ranks views best-first and lays them in ONE grid. The top pick spans the full
 *  row (featured) but stays in the SAME parent list as the rest — so keying by
 *  slot preserves identity and cards animate into rank position (via the shared
 *  LayoutGroup) instead of remounting when a variant becomes the winner. */
export function VariantGrid({
  views,
  interactive = true,
  onShip,
  onRescore,
}: {
  views: VariantView[];
  interactive?: boolean;
  onShip?: (v: VariantView) => Promise<void>;
  onRescore?: (v: VariantView) => Promise<void>;
}) {
  const sorted = [...views].sort(compareViews);
  const scored = sorted.filter((v) => v.status === "scored");
  const rankOf = new Map<number, number>();
  scored.forEach((v, i) => rankOf.set(v.slot, i + 1));
  const topSlot = scored[0]?.slot ?? null;

  return (
    <LayoutGroup>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((v) => {
          const featured = v.slot === topSlot;
          return (
            <VariantCard
              key={v.slot}
              view={v}
              rank={rankOf.get(v.slot) ?? null}
              featured={featured}
              interactive={interactive}
              className={featured ? "sm:col-span-2 xl:col-span-3" : undefined}
              onShip={onShip}
              onRescore={onRescore}
            />
          );
        })}
      </div>
    </LayoutGroup>
  );
}
