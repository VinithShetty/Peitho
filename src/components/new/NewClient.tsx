"use client";
import { useState } from "react";
import type { BriefInput } from "@/lib/validation/generate";
import { BriefForm } from "@/components/brief/BriefForm";
import { LiveRun } from "@/components/results/LiveRun";

export function NewClient() {
  const [brief, setBrief] = useState<BriefInput | null>(null);

  if (brief) {
    return <LiveRun brief={brief} onNewBrief={() => setBrief(null)} />;
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-8">
        <h1 className="text-h1 text-ink">Write a brief</h1>
        <p className="mt-1.5 text-body text-ink-muted">
          Describe the product and offer. Peitho generates variants, then scores each one
          with a second, independent pass.
        </p>
      </div>
      <BriefForm onSubmit={setBrief} />
    </div>
  );
}
