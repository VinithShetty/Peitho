import type { PlatformConfig } from "./platforms";
import type { VariantObject } from "./schema";

export type LimitStatus = "ok" | "clamped" | "flagged";

export interface EnforcedVariant {
  slot: number;
  headline: string;
  body: string;
  limitStatus: LimitStatus;
  limitNotes: string[];
}

const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Visual character count: emoji = 1, combining marks fold into their base. */
export function graphemeLen(s: string): number {
  const it = seg.segment(s)[Symbol.iterator]();
  let n = 0;
  for (let r = it.next(); !r.done; r = it.next()) n++;
  return n;
}

/** Clamp on a grapheme boundary, preferring the last word break so copy still reads. */
export function clampToGraphemes(s: string, max: number): string {
  const parts = [...seg.segment(s)];
  if (parts.length <= max) return s;
  let cut = parts
    .slice(0, max)
    .map((p) => p.segment)
    .join("");
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > max * 0.6) cut = cut.slice(0, lastSpace);
  return cut.trimEnd();
}

/**
 * Apply the platform's per-field overflow policy. Google Search RSA fields clamp
 * (upload-safe); Facebook/Instagram/LinkedIn flag (display-truncate, keep copy).
 * Under-length is never enforced — we do not pad.
 */
export function enforceVariant(
  platform: PlatformConfig,
  raw: VariantObject,
  slot: number,
): EnforcedVariant {
  const notes: string[] = [];
  let status: LimitStatus = "ok";
  const result = { headline: raw.headline, body: raw.body };

  for (const field of platform.fields) {
    const val = result[field.key];
    const len = graphemeLen(val);
    if (len <= field.maxChars) continue;

    if (field.overflow === "clamp") {
      result[field.key] = clampToGraphemes(val, field.maxChars);
      notes.push(
        `${field.label} clamped ${len}→${graphemeLen(result[field.key])} (max ${field.maxChars})`,
      );
      status = "clamped";
    } else {
      notes.push(`${field.label} is ${len} chars, over the ${field.maxChars} display limit`);
      if (status === "ok") status = "flagged";
    }
  }

  return {
    slot,
    headline: result.headline,
    body: result.body,
    limitStatus: status,
    limitNotes: notes,
  };
}
