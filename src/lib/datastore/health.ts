import "server-only";
import { getStore, isMockMode } from "@/lib/config/server";
import { isSchemaSetupError } from "@/lib/http/errors";

/**
 * In live mode, probe whether the schema has been created. A cheap read against
 * `generations` for a nonexistent user returns [] when the table exists (RLS/no
 * match) and throws PGRST205 when it doesn't — so this distinguishes "DB not set
 * up" from a working (possibly empty) database without needing an auth session.
 */
export async function liveDbNeedsSetup(): Promise<boolean> {
  if (isMockMode()) return false;
  try {
    const store = await getStore();
    await store.listGenerations("00000000-0000-0000-0000-000000000000", { limit: 1 });
    return false;
  } catch (e) {
    return isSchemaSetupError(e);
  }
}
