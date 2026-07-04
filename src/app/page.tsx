import Link from "next/link";
import { ArrowRight, Gauge, Layers, ShieldCheck } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { ScoreDial } from "@/components/score/ScoreDial";
import { isMockMode } from "@/lib/config/server";
import type { DimView } from "@/lib/scoring/display";

export const dynamic = "force-dynamic";

const SAMPLE: DimView[] = [
  { key: "hook", label: "Hook", weight: 0.3, score: 86, rationale: "Reclaims a daily pain in six plain words." },
  { key: "clarity", label: "Clarity", weight: 0.25, score: 84, rationale: "Offer and benefit legible in one read." },
  { key: "cta", label: "CTA", weight: 0.2, score: 74, rationale: "Clear trial offer; the verb could push harder." },
  { key: "brand_voice", label: "Voice", weight: 0.15, score: 88, rationale: "Confident and dry, exactly on register." },
  { key: "policy", label: "Policy", weight: 0.1, score: 96, rationale: "No unsupported claims or restricted phrasing." },
];

export default function Home() {
  const demo = isMockMode();
  return (
    <>
      <AppHeader demo={demo} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-16 md:grid-cols-2 md:py-24">
          <div>
            <p className="text-label uppercase tracking-widest text-accent">
              Generate · score · ship
            </p>
            <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
              The ad copy tool that grades its own work.
            </h1>
            <p className="mt-4 max-w-md text-body text-ink-muted">
              Describe a product and offer. Peitho writes several variants, then a
              second, independent model pass scores each one on a fixed rubric and
              ranks the winner. You ship the one the numbers like.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/new"
                className="inline-flex h-11 items-center gap-2 rounded-sm bg-accent px-5 text-body font-medium text-accent-contrast shadow-1 transition-colors duration-1 hover:bg-accent-hover"
              >
                Write your first brief
                <ArrowRight size={16} />
              </Link>
              <Link
                href="/history"
                className="inline-flex h-11 items-center rounded-sm px-4 text-body text-ink-muted transition-colors duration-1 hover:text-ink"
              >
                See an example
              </Link>
            </div>
          </div>

          <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 shadow-2">
            <ScoreDial composite={84} dims={SAMPLE} size={200} />
            <p className="text-center text-sm text-ink-muted">
              Composite from five weighted dimensions —
              <span className="text-ink"> the score is the loudest thing on screen.</span>
            </p>
          </div>
        </section>

        <section className="grid gap-4 border-t border-border py-14 sm:grid-cols-3">
          <Feature
            icon={<Layers size={18} />}
            title="A measurable quality layer"
            body="Scoring is a separate model call from writing — the judge has no ego in copy it didn't author, so it grades closer to a neutral rubric."
          />
          <Feature
            icon={<ShieldCheck size={18} />}
            title="Reliable by design"
            body="Structured output with one repair pass, retries with backoff, hard timeouts, spend caps, and idempotency — a bad model response never crashes a batch."
          />
          <Feature
            icon={<Gauge size={18} />}
            title="Cost and latency, in the open"
            body="Every run shows what it cost and how long it took. Partial results are a first-class state, not an error page."
          />
        </section>
      </main>
    </>
  );
}

function Feature({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-md border border-border bg-surface p-5">
      <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-accent-subtle text-accent">
        {icon}
      </div>
      <h3 className="mt-3 text-h3 text-ink">{title}</h3>
      <p className="mt-1.5 text-sm text-ink-muted">{body}</p>
    </div>
  );
}
