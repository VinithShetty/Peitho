import { getStore } from "@/lib/config/server";
import { requireUserId } from "@/lib/auth/session";
import { assertWithinRateLimit } from "@/lib/billing/ratelimit";
import { ShipBodySchema } from "@/lib/validation/generate";
import { PeithoError, toErrorResponse } from "@/lib/http/errors";
import { PLATFORM_LABEL } from "@/lib/domain/enums";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Mark the winner shipped (single winner per batch) and return the export payload
 *  the client copies/downloads. Shipping an unscored variant is allowed (warned);
 *  shipping a failed variant is a CONFLICT. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const requestId = crypto.randomUUID();
  try {
    const userId = await requireUserId();
    const store = await getStore();
    const { id } = await ctx.params;

    assertWithinRateLimit(userId, "ship");

    let raw: unknown = {};
    try {
      raw = await req.json();
    } catch {
      /* body optional */
    }
    const parsed = ShipBodySchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw new PeithoError("VALIDATION_ERROR", "Invalid ship request.", {
        details: parsed.error.flatten(),
      });
    }

    const variant = await store.getVariant(userId, id);
    if (variant.status === "failed" || !variant.headline) {
      throw new PeithoError("CONFLICT", "You can't ship a variant that didn't generate.");
    }

    const shipped = await store.shipVariant(userId, id);
    const brief = await loadPlatform(store, userId, shipped.generation_id);

    return Response.json(
      {
        ok: true,
        variantId: shipped.id,
        shippedAt: shipped.updated_at,
        warning: shipped.composite_score == null ? "shipped_unscored" : undefined,
        export: {
          headline: shipped.headline,
          body: shipped.body,
          platform: brief.platform,
          platformLabel: PLATFORM_LABEL[brief.platform],
          composite: shipped.composite_score,
          imageUrl: null,
        },
      },
      { headers: { "x-request-id": requestId } },
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}

async function loadPlatform(
  store: Awaited<ReturnType<typeof getStore>>,
  userId: string,
  generationId: string,
) {
  const gen = await store.getGeneration(userId, generationId);
  return store.getBrief(userId, gen.brief_id);
}
