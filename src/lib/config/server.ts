import "server-only";
import type { LLMClient } from "@/lib/llm/types";
import { MockLLMClient } from "@/lib/llm/mock-client";
import { OllamaLLMClient } from "@/lib/llm/ollama-client";
import type { DataStore } from "@/lib/datastore/types";
import { LocalDataStore } from "@/lib/datastore/local";
import { SupabaseDataStore } from "@/lib/datastore/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The ONE place the app decides mock vs live. Mock when explicitly forced OR
 * when real infra env is absent (so the app always boots and demos with zero
 * external accounts). Live requires BOTH Supabase creds AND an explicit provider
 * opt-in (OLLAMA_BASE_URL or OPENAI_API_KEY) — merely having Supabase is not
 * enough, so we never silently point at an Ollama that isn't running.
 */
export function isMockMode(): boolean {
  if (process.env.PEITHO_MOCK === "1") return true;
  const hasSupabase =
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const hasProvider = !!process.env.OLLAMA_BASE_URL || !!process.env.OPENAI_API_KEY;
  return !(hasSupabase && hasProvider);
}

let _llm: LLMClient | null = null;
export function getLLMClient(): LLMClient {
  if (_llm) return _llm;
  _llm = isMockMode() ? new MockLLMClient() : new OllamaLLMClient();
  return _llm;
}

/** The provider id we stamp on rows this request will write. */
export function activeProvider(): "mock" | "ollama" {
  return isMockMode() ? "mock" : "ollama";
}

// Pinned to globalThis so the ONE in-memory store is shared across every module
// bundle in the Node process — route handlers and RSC pages are bundled
// separately in dev, and a plain module-level singleton would give each its own
// copy (history + permalinks would then never see live runs).
declare global {
  var __peithoLocalStore: LocalDataStore | undefined;
}

/**
 * The active DataStore. Mock: a process-wide in-memory singleton (on globalThis).
 * Live: a NEW per-request instance built from the caller's cookie-scoped Supabase
 * client (carries the user's JWT, so it must never be cached across requests).
 */
export async function getStore(): Promise<DataStore> {
  if (isMockMode()) {
    globalThis.__peithoLocalStore ??= new LocalDataStore();
    return globalThis.__peithoLocalStore;
  }
  const sb = await createSupabaseServerClient();
  return new SupabaseDataStore(sb);
}
