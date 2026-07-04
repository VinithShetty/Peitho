import { Database, Zap } from "lucide-react";

/** Shown when the app is in live mode but the Supabase schema hasn't been created
 *  yet — a clear "run the migration" screen instead of a raw PGRST205 error. */
export function SetupNotice() {
  return (
    <div className="mx-auto max-w-xl">
      <div className="rounded-lg border border-border bg-surface p-8 shadow-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-accent-subtle text-accent">
          <Database size={20} />
        </div>
        <h1 className="mt-4 text-h1 text-ink">Finish your database setup</h1>
        <p className="mt-2 text-body text-ink-muted">
          Peitho is in live mode (Supabase is configured), but the tables don&apos;t exist
          yet. Create the schema, then reload.
        </p>

        <ol className="mt-6 flex flex-col gap-4">
          <Step n={1}>
            Open your Supabase project → <span className="text-ink">SQL Editor</span> → New
            query.
          </Step>
          <Step n={2}>
            Paste the contents of{" "}
            <code className="rounded-xs bg-surface-2 px-1.5 py-0.5 font-mono text-sm text-ink">
              supabase/migrations/0001_init.sql
            </code>{" "}
            and run it.
          </Step>
          <Step n={3}>
            Reload this page. If the error lingers a few seconds, reload PostgREST&apos;s cache
            (Settings → API → Reload schema).
          </Step>
        </ol>

        <div className="mt-6 flex items-start gap-2.5 rounded-md border border-border bg-surface-2 p-3">
          <Zap size={15} className="mt-0.5 shrink-0 text-accent" />
          <p className="text-sm text-ink-muted">
            Not ready for Supabase? Add{" "}
            <code className="font-mono text-ink">PEITHO_MOCK=1</code> to{" "}
            <code className="font-mono text-ink">.env.local</code> and restart — the app runs
            fully on an in-memory demo store.
          </p>
        </div>
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border font-mono text-sm text-ink-muted tabular-nums">
        {n}
      </span>
      <span className="pt-0.5 text-sm text-ink-muted">{children}</span>
    </li>
  );
}
