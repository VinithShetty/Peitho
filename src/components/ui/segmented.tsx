"use client";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-1 rounded-sm border border-border bg-surface-2 p-1"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 rounded-xs px-3 py-1.5 text-sm font-medium transition-colors duration-1 whitespace-nowrap",
              active
                ? "bg-accent-subtle text-ink shadow-1"
                : "text-ink-muted hover:text-ink",
            )}
            title={o.hint}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
