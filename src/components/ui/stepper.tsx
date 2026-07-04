"use client";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function Stepper({
  value,
  min,
  max,
  onChange,
  ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  ariaLabel: string;
}) {
  const dec = () => onChange(Math.max(min, value - 1));
  const inc = () => onChange(Math.min(max, value + 1));
  return (
    <div
      className="inline-flex items-center rounded-sm border border-border bg-surface-2"
      role="group"
      aria-label={ariaLabel}
    >
      <StepBtn onClick={dec} disabled={value <= min} label="Fewer">
        <Minus size={16} />
      </StepBtn>
      <span className="w-10 text-center font-mono text-body tabular-nums" aria-live="polite">
        {value}
      </span>
      <StepBtn onClick={inc} disabled={value >= max} label="More">
        <Plus size={16} />
      </StepBtn>
    </div>
  );
}

function StepBtn({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "flex h-10 w-10 items-center justify-center text-ink-muted transition-colors duration-1",
        "hover:text-ink disabled:opacity-30 disabled:hover:text-ink-muted",
      )}
    >
      {children}
    </button>
  );
}
