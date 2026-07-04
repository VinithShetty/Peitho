import "server-only";
import type { DataStore } from "@/lib/datastore/types";
import { spendCaps } from "@/lib/config/constants";
import { PeithoError } from "@/lib/http/errors";

/**
 * Enforce spend caps BEFORE any provider call, using the pre-call estimate.
 * Per-request ceiling is checked against the estimate; the per-user daily cap is
 * checked against (today's ACTUAL spend + this estimate). Actuals are recorded
 * after each call via `store.recordUsage`, so the daily sum reconciles over time.
 */
export async function assertWithinSpendCaps(args: {
  store: DataStore;
  userId: string;
  isMock: boolean;
  estimateUsd: number;
}): Promise<void> {
  const caps = spendCaps(args.isMock);

  if (args.estimateUsd > caps.perRequestMaxUsd) {
    throw new PeithoError(
      "COST_CAP_EXCEEDED",
      `This request's estimated cost ($${args.estimateUsd.toFixed(4)}) exceeds the per-request limit ($${caps.perRequestMaxUsd.toFixed(2)}). Try fewer variants.`,
    );
  }

  const spentToday = await args.store.getSpendTodayUsd(args.userId);
  if (spentToday + args.estimateUsd > caps.perUserDailyUsd) {
    throw new PeithoError(
      "DAILY_CAP_EXCEEDED",
      `You've reached today's spend cap ($${caps.perUserDailyUsd.toFixed(2)}). It resets at midnight UTC.`,
    );
  }
}
