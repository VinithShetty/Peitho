import type { ZodType } from "zod";
import type { CompleteParams, LLMClient, LLMResult } from "./types";
import { LLMError } from "./types";
import { withReliability } from "./reliability";
import { extractJson } from "./extract-json";
import { round6 } from "./cost";
import { TIMEOUTS } from "@/lib/config/constants";

export interface StructuredResult<T> {
  data: T;
  /** Usage/cost/model of the successful call (the repair call if repaired). */
  raw: LLMResult;
  repaired: boolean;
}

export interface StructuredOpts {
  /** A short, human-readable description of the target shape for the repair prompt. */
  repairHint: string;
  /** Per-attempt transport retry budget (default from RETRY). */
  maxRetries?: number;
}

/**
 * Run a completion whose text must match `schema`. Transport failures retry via
 * `withReliability`; a schema-invalid-but-transported response triggers EXACTLY
 * one JSON-repair attempt. If the repair also fails we throw an LLMError('schema')
 * — the caller marks that unit failed and continues (never crashes the batch).
 */
export async function completeStructured<T>(
  client: LLMClient,
  params: CompleteParams,
  schema: ZodType<T>,
  opts: StructuredOpts,
): Promise<StructuredResult<T>> {
  const first = await runOnce(client, params, opts.maxRetries);
  const parsedFirst = tryParse(schema, first.text);
  if (parsedFirst.ok) return { data: parsedFirst.data, raw: first, repaired: false };

  const repairParams: CompleteParams = {
    ...params,
    temperature: 0,
    timeoutMs: TIMEOUTS.repairMs,
    messages: [
      ...params.messages,
      { role: "assistant", content: first.text },
      {
        role: "user",
        content:
          "Your previous output was invalid JSON. Return ONLY a single valid JSON " +
          "object matching this shape, with no prose, no markdown fences, no extra text:\n" +
          opts.repairHint +
          `\nThe parse error was: ${parsedFirst.error}`,
      },
    ],
  };

  const repaired = await runOnce(client, repairParams, 1);
  const parsedRepair = tryParse(schema, repaired.text);
  if (parsedRepair.ok) {
    // The first (schema-failed but transported) call still cost real tokens —
    // bill BOTH calls so spend accounting / caps don't under-count.
    return {
      data: parsedRepair.data,
      raw: {
        ...repaired,
        usage: {
          tokensIn: first.usage.tokensIn + repaired.usage.tokensIn,
          tokensOut: first.usage.tokensOut + repaired.usage.tokensOut,
        },
        costUsd: round6(first.costUsd + repaired.costUsd),
        repaired: true,
      },
      repaired: true,
    };
  }

  throw new LLMError(
    "schema",
    `Structured parse failed after repair: ${parsedRepair.error}`,
  );
}

async function runOnce(
  client: LLMClient,
  params: CompleteParams,
  maxRetries?: number,
): Promise<LLMResult> {
  return withReliability((signal) => client.complete({ ...params, signal }), {
    timeoutMs: params.timeoutMs,
    maxRetries,
    signal: params.signal,
  });
}

type Parsed<T> = { ok: true; data: T } | { ok: false; error: string };

function tryParse<T>(schema: ZodType<T>, text: string): Parsed<T> {
  const candidate = extractJson(text);
  if (candidate === null) return { ok: false, error: "no JSON object found in output" };
  let json: unknown;
  try {
    json = JSON.parse(candidate);
  } catch (e) {
    return { ok: false, error: `JSON.parse failed: ${(e as Error).message}` };
  }
  const res = schema.safeParse(json);
  return res.success
    ? { ok: true, data: res.data }
    : { ok: false, error: res.error.message.slice(0, 300) };
}
