import "server-only";
import { isMockMode } from "@/lib/config/server";
import { DEMO_USER } from "@/lib/datastore/local";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PeithoError } from "@/lib/http/errors";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

/** Resolve the authenticated user id, or throw UNAUTHENTICATED. Mock → demo user. */
export async function requireUserId(): Promise<string> {
  if (isMockMode()) return DEMO_USER.id;
  const sb = await createSupabaseServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw new PeithoError("UNAUTHENTICATED", "Please sign in.");
  return user.id;
}

/** The current user (or null). Used by pages to decide login vs app. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (isMockMode()) {
    return { id: DEMO_USER.id, email: DEMO_USER.email, name: DEMO_USER.name };
  }
  const sb = await createSupabaseServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  return {
    id: user.id,
    email: user.email ?? null,
    name:
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      null,
  };
}
