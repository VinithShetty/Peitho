# Peitho

**Describe a product and offer; Peitho writes several ad variants, then a second, independent model pass scores each one against a fixed rubric and ranks the winner.** You regenerate, edit, and ship the one the numbers like.

The point of the product isn't raw generation — it's the **measurable quality layer** and the **reliability engineering** around the LLM calls. Cost, latency, failure modes, and edge cases are treated as first-class, not afterthoughts.

> Named for Peitho, the Greek goddess of persuasion — the thing the product does: turn a brief into persuasive copy.

---

## Quick start (zero setup)

```bash
npm install
npm run dev      # → http://localhost:3000
```

With **no environment variables**, Peitho boots in **mock mode**: a deterministic mock model streams realistic variants and scores, and an in-memory store holds your history. No accounts, no API keys, nothing to configure. The whole brief → generate → score → rank → ship → history loop is fully exercisable offline.

Try it: open `/new`, describe a product, and generate. To see the reliability paths on purpose, put one of these words in the **Product** field:

- `failscore` → scoring fails for that batch → variants render **Unscored** (still shippable) and the batch is marked **partial**.
- `failgen` → one variant fails to generate → it shows a **failed** card and the batch is **partial**.

(You'll also see a **repaired** chip on ~1 in 6 runs — the JSON-repair path recovering malformed model output.)

---

## The core loop

1. **Brief** — product, offer, audience, brand voice (preset + optional note), platform, and how many variants (3–6). Platform constrains length and format.
2. **Generate** — N variants stream in from one call; each variant appears the instant its JSON object closes in the stream.
3. **Score** — each variant is graded by a **separate, independent** model call on five dimensions (0–100 each), streamed in as they resolve.
4. **Rank** — variants sort best-first by a server-computed composite, with a "Top pick" and a per-dimension breakdown.
5. **Ship** — copy/export the winner; it's marked shipped and shows up in History.
6. **History** — every brief and its variants are browsable; each has a shareable permalink.

---

## Architecture

```
Browser (React 19 / Next 16 App Router, Tailwind v4)
  │  fetch + ReadableStream (SSE)          ← POST body + auth means no EventSource
  ▼
Route Handlers  (Node runtime, server-only)
  /api/generate   stream: generate → per-variant independent score → rank → done
  /api/score      re-score one or many variants (JSON)
  /api/variants/[id]/ship   mark winner + return export payload
  │
  ├── lib/llm/*        provider abstraction + reliability wrapper (timeout, retry, repair, cost)
  ├── lib/generation/* platform-aware prompts, streaming extractor, char enforcement
  ├── lib/scoring/*    judge prompt, strict zod schema, server-side composite, ranking
  ├── lib/billing/*    pre-call spend caps + fixed-window rate limits
  ├── lib/datastore/*  DataStore interface → Supabase (live) | in-memory (mock)
  └── lib/config/server.ts   the ONE switch: provider + store + auth, chosen by env
```

**One switch, three swaps.** `lib/config/server.ts` + `lib/auth/session.ts` are the only places that know whether we're mock or live. It's mock when `PEITHO_MOCK=1` **or** when Supabase creds are absent — so the app always boots. Everything downstream (LLM pipeline, scoring, UI) is mode-agnostic.

**Stack:** Next.js 16 (App Router, TypeScript strict) · Tailwind v4 + shadcn-style primitives · framer-motion (sparingly) · zod at every trust boundary · Supabase (Postgres + Auth + RLS) · local Ollama as the default provider (swappable).

---

## Engineering decisions (the interesting part)

### Why scoring is a separate model call
Generation and scoring are two distinct calls with **different system prompts, different temperatures, and no shared history**. A model asked to grade copy it just wrote inflates the score — it rationalizes its own choices. A fresh judge that receives the variant as opaque input it didn't author grades closer to a neutral rubric. Splitting the calls also lets each use the right decoding regime (creative generation at temp 0.85; near-deterministic scoring at temp 0.1) and gives each its own cost/latency/failure record.

**The composite is computed on the server** from the five validated integer scores (`lib/scoring/weights.ts`, weights 0.30/0.25/0.20/0.15/0.10). The judge is never asked for, and the zod schema (`.strict()`) never accepts, a total — so the model can't game the ranking.

### Failure modes — none of them crash the app
- **Structured output + one repair.** Every model response is parsed through zod. On failure, exactly one repair attempt ("return only valid JSON matching this schema"); if that also fails, the *unit* is marked failed and the batch continues.
- **Retries with backoff.** Transport errors (429/5xx/timeout/network) retry up to 2× with exponential backoff + full jitter, respecting `Retry-After`. Retryable vs. fatal is a typed distinction (`LLMError.kind`).
- **Hard timeouts.** Every external call has an `AbortController` wall-clock budget; a hung model can't wedge a request.
- **Graceful degradation.** A variant that generates fine but can't be graded becomes **Unscored** (still shippable). A batch with some failures is **partial** — a first-class, shippable state, never an error page.

### Spend caps + rate limits (before the provider call)
Cost is **estimated pre-call** from prompt size and a per-model rate card, checked against a **per-request** ceiling and a **per-user daily** cap *before* any provider call; **actuals** are recorded to an append-only `usage_events` ledger after. Local Ollama is free, but priced through the same code path so switching to a paid provider is a one-line rate-card add — and the mock uses a synthetic price so the caps are demoable (trip `DAILY_CAP_EXCEEDED` on purpose). Per-user fixed-window rate limits guard the LLM routes.

### Idempotency (no double-billing)
Each generate submit carries a client-minted UUID. A DB `UNIQUE(user_id, idempotency_key)` plus a replay branch means a double-click or a "Retry" reuses the **same** key and **replays the existing generation** from persistence — no second provider call, no second charge.

### Prompt-injection hygiene
The untrusted brief (product/offer/audience/note) lives **only** inside a delimited user turn, never the system prompt, which explicitly instructs the model to treat that block as data. Fields are control-char-stripped and forged delimiters are neutralized.

### Cost & latency, in the open
Every run surfaces its total cost, wall latency, model, and scored count. History shows per-run cost. This is the whole ethos made visible.

---

## Going live (optional)

1. Create a Supabase project and run `supabase/migrations/0001_init.sql` (schema + RLS + the signup trigger).
2. Run a local model: `ollama run llama3.1`.
3. Copy `.env.example` → `.env.local`, remove `PEITHO_MOCK=1`, and set:
   ```
   NEXT_PUBLIC_SUPABASE_URL=…
   NEXT_PUBLIC_SUPABASE_ANON_KEY=…
   OLLAMA_BASE_URL=http://localhost:11434/v1
   OLLAMA_MODEL=llama3.1
   ```
   Live mode turns on only when **both** Supabase creds and a provider signal are present; missing either falls back to mock.

Auth is Supabase (email magic link + Google OAuth). Every table is RLS-scoped by `user_id`; the app also asserts ownership in code so the mock (which has no RLS) behaves identically.

---

## Deploy for free (Vercel + Supabase + Groq)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/VinithShetty/Peitho&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,OLLAMA_BASE_URL,OLLAMA_API_KEY,OLLAMA_MODEL&project-name=peitho&repository-name=peitho)

Every layer has a genuinely-free tier. The `OllamaLLMClient` speaks the **OpenAI-compatible** protocol, so pointing it at **Groq's free API** needs only env vars — no code change.

**1. Supabase (free)** — run `supabase/migrations/0001_init.sql` in the SQL Editor. Under **Auth → URL Configuration**, set the Site URL to your Vercel URL and add `https://<app>.vercel.app/auth/callback` to **Redirect URLs** (magic links break in prod otherwise).

**2. Groq (free)** — create an API key at [console.groq.com](https://console.groq.com) (`gsk_…`).

**3. Vercel (free Hobby)** — click **Deploy** above (or import the repo) and set these env vars:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your anon key |
| `OLLAMA_BASE_URL` | `https://api.groq.com/openai/v1` |
| `OLLAMA_API_KEY` | `gsk_…` (your Groq key) |
| `OLLAMA_MODEL` | `llama-3.1-8b-instant` |

Leave `PEITHO_MOCK` **unset**. With both Supabase creds and a provider present, the app boots in live mode and routes the same client at Groq — full auth, persistence, and the generate → score → rank → ship → history loop.

**Fastest, zero-account demo:** set only `PEITHO_MOCK=1`. It deploys instantly with no external services, but the in-memory store is per-serverless-instance, so History and permalinks won't persist (the live generate → score loop still works).

Notes: `maxDuration` is 60s (within the Hobby cap); the in-memory rate limiter is per-instance (swap in Upstash/Redis for multi-instance) while the Supabase-backed spend cap is the authoritative cost guard.

---

## Scope

**Built (M0 + M1):** foundation (auth, schema, RLS, design system, deploy-ready), the full brief → generate → score → rank → ship → history loop, the signature score visualization, run stats, re-score, and the mock demo path.

**Dormant seams (no migration needed to light up):** `variants.image_url` / `image_status` columns and the `ImageClient` interface for image generation (M3); `provider` values `openai`/`anthropic` and the rate card for other providers; `profiles.plan` for the Stripe upgrade gate (M4).

**Not built yet:** image generation, inline edit, single-variant regenerate, Stripe billing.

---

## Project layout

```
src/
  app/                    pages + route handlers
    api/generate          SSE generate→score→rank
    api/score             re-score (JSON)
    api/variants/[id]/ship
    new · brief/[id] · history · login · auth/callback
  components/             ui primitives, ScoreDial + legend, results, brief form
  hooks/useGenerateStream.ts   SSE reducer
  lib/
    llm/                  LLMClient, reliability, cost, ollama + mock clients
    generation/           platforms, voices, prompts, schema, enforce, streaming
    scoring/              prompt, schema, weights + composite, rank
    datastore/            interface + supabase + in-memory
    billing/              caps + rate limit
    config/ · http/ · auth/ · supabase/
supabase/migrations/0001_init.sql
```

Type-safe throughout (`npx tsc --noEmit` is clean); zod at every trust boundary.
