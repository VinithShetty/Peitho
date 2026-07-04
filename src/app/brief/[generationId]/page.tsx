import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getStore, isMockMode } from "@/lib/config/server";
import { isSchemaSetupError } from "@/lib/http/errors";
import { variantToView } from "@/lib/results-model";
import { BRAND_VOICE_LABEL, PLATFORM_LABEL } from "@/lib/domain/enums";
import type { GenerationSummary } from "@/lib/http/sse";
import { AppHeader } from "@/components/AppHeader";
import { SetupNotice } from "@/components/SetupNotice";
import { StaticResults } from "@/components/results/StaticResults";

export const dynamic = "force-dynamic";

export default async function BriefResultPage({
  params,
}: {
  params: Promise<{ generationId: string }>;
}) {
  const { generationId } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const store = await getStore();

  let summary: GenerationSummary;
  let views;
  let chips: string[];
  let product: string;
  try {
    const gen = await store.getGeneration(user.id, generationId);
    const brief = await store.getBrief(user.id, gen.brief_id);
    const variants = await store.listVariantsByGeneration(user.id, generationId);
    views = variants.map(variantToView);
    const scored = variants.filter((v) => v.composite_score != null);
    product = brief.product;
    chips = [
      brief.product,
      PLATFORM_LABEL[brief.platform],
      BRAND_VOICE_LABEL[brief.brand_voice_preset],
      `${brief.variant_count} variants`,
    ];
    summary = {
      total: brief.variant_count,
      generated: variants.filter((v) => v.status !== "failed").length,
      scored: scored.length,
      failed: variants.filter((v) => v.status === "failed").length,
      unscored: variants.filter((v) => v.status !== "failed" && v.composite_score == null).length,
      bestVariantId: scored[0]?.id ?? null,
      actualCostUsd: gen.total_cost_usd,
      latencyMs: gen.total_latency_ms,
      model: gen.model,
    };
  } catch (e) {
    if (isSchemaSetupError(e)) {
      return (
        <>
          <AppHeader active="history" demo={isMockMode()} />
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <SetupNotice />
          </main>
        </>
      );
    }
    notFound();
  }

  return (
    <>
      <AppHeader active="history" demo={isMockMode()} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="mb-4 text-h2 text-ink text-pretty">{product}</h1>
        <StaticResults summary={summary} initialViews={views} chips={chips} />
      </main>
    </>
  );
}
