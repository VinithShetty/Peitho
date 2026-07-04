import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Supabase OAuth / magic-link callback: exchange the code for a session cookie. */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  // Only allow same-origin, path-only redirects (no `//host` or absolute URLs) —
  // otherwise the trusted auth domain becomes an open redirector.
  const rawNext = url.searchParams.get("next");
  const next = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/new";
  if (code) {
    try {
      const sb = await createSupabaseServerClient();
      await sb.auth.exchangeCodeForSession(code);
    } catch {
      return NextResponse.redirect(new URL("/login?error=auth", url.origin));
    }
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
