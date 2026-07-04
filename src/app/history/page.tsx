import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";
import { getStore, isMockMode } from "@/lib/config/server";
import { isSchemaSetupError } from "@/lib/http/errors";
import { AppHeader } from "@/components/AppHeader";
import { SetupNotice } from "@/components/SetupNotice";
import { scoreColorVar } from "@/lib/score-color";
import { PLATFORM_LABEL } from "@/lib/domain/enums";
import { formatDate, formatUsd } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const store = await getStore();

  let rows;
  try {
    const gens = await store.listGenerations(user.id, { limit: 50 });
    rows = await Promise.all(
      gens.map(async (g) => {
        const brief = await store.getBrief(user.id, g.brief_id).catch(() => null);
        const variants = await store.listVariantsByGeneration(user.id, g.id);
        const top = variants.find((v) => v.composite_score != null) ?? null;
        return {
          g,
          brief,
          top,
          count: variants.length,
          shipped: variants.some((v) => v.is_shipped),
        };
      }),
    );
  } catch (e) {
    if (!isSchemaSetupError(e)) throw e;
    return (
      <>
        <AppHeader active="history" demo={isMockMode()} />
        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <SetupNotice />
        </main>
      </>
    );
  }

  return (
    <>
      <AppHeader active="history" demo={isMockMode()} />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-6 flex items-end justify-between">
          <h1 className="text-h1 text-ink">History</h1>
          <Link href="/new" className="text-sm text-accent hover:text-accent-hover">
            New brief →
          </Link>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-md border border-border bg-surface p-10 text-center">
            <h2 className="text-h2 text-ink">No briefs yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-ink-muted">
              Write a brief and Peitho will generate and score variants for you.
            </p>
            <Link
              href="/new"
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-sm bg-accent px-4 text-body font-medium text-accent-contrast hover:bg-accent-hover"
            >
              Write your first brief <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map(({ g, brief, top, count, shipped }) => (
              <li key={g.id}>
                <Link
                  href={`/brief/${g.id}`}
                  className="flex items-center gap-4 rounded-md border border-border bg-surface p-4 transition-colors duration-1 hover:border-ink-faint"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-surface-2">
                    <span
                      className="font-mono text-body font-semibold tabular-nums"
                      style={{ color: scoreColorVar(top?.composite_score) }}
                    >
                      {top?.composite_score != null ? Math.round(top.composite_score) : "—"}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-body text-ink">
                      {brief?.product ?? "Brief"}
                    </div>
                    <div className="mt-0.5 text-sm text-ink-muted">
                      {brief ? PLATFORM_LABEL[brief.platform] : "—"} · {count} variants ·{" "}
                      {formatDate(g.created_at)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <div className="font-mono text-ink-muted tabular-nums">
                      {formatUsd(g.total_cost_usd)}
                    </div>
                    {shipped && <div className="text-xs text-score-good">shipped</div>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
