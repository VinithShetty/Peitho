/**
 * Shared hardening for untrusted brief/variant text before it enters ANY prompt
 * (generation or scoring). Both prompt builders MUST run this so a brief can't
 * forge a delimiter and break out of its data block — the generation and scoring
 * subsystems use different sentinels, so neutralization is generic (any `<<<…>>>`).
 */

/** Replace control characters (< 0x20 and DEL) with spaces. */
export function stripControlChars(s: string): string {
  return Array.from(s)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? " " : ch;
    })
    .join("");
}

/** Defuse ALL delimiter forgery generically: `<<<X>>>` → `[[X]]`, regardless of
 *  the exact sentinel name (BRIEF, END_BRIEF, BRIEF_CONTEXT, AD_VARIANT, …). */
export function neutralizeSentinels(s: string): string {
  return s.replace(/<+</g, "[[").replace(/>+>/g, "]]");
}

/** Full sanitize used on every untrusted field before interpolation. */
export function sanitizeUntrusted(s: string): string {
  return neutralizeSentinels(stripControlChars(s))
    .replace(/\s{3,}/g, "  ")
    .trim();
}
