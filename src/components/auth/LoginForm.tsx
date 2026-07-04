"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PeithoLogo } from "@/components/AppHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function LoginForm({ demo }: { demo: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (demo) {
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center shadow-2">
        <PeithoLogo size={48} className="mx-auto mb-4" />
        <h1 className="text-h2 text-ink">Demo mode</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm text-ink-muted">
          No account needed. Everything runs locally with a mock model and an in-memory
          store. Add Supabase + a provider to switch to live sign-in.
        </p>
        <Link
          href="/new"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-sm bg-accent px-4 text-body font-medium text-accent-contrast hover:bg-accent-hover"
        >
          Enter Peitho <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  const sb = safeClient();

  const sendMagic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sb) {
      setError("Auth is not configured.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
    else setSent(true);
    setBusy(false);
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-8 shadow-2">
      <PeithoLogo size={48} className="mb-4" />
      <h1 className="text-h2 text-ink">Sign in to Peitho</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        We&apos;ll email you a magic link to sign in.
      </p>

      {sent ? (
        <p className="mt-6 rounded-sm border border-border bg-surface-2 p-4 text-sm text-ink">
          Check your inbox — we sent a sign-in link to{" "}
          <span className="text-ink-muted">{email}</span>.
        </p>
      ) : (
        <form onSubmit={sendMagic} className="mt-6 flex flex-col gap-3">
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@work.com"
          />
          <Button type="submit" variant="primary" disabled={busy}>
            <Mail size={16} />
            {busy ? "Sending…" : "Send magic link"}
          </Button>
          {error && <p className="text-sm text-score-bad">{error}</p>}
        </form>
      )}
    </div>
  );
}

function safeClient() {
  try {
    return getSupabaseBrowserClient();
  } catch {
    return null;
  }
}
