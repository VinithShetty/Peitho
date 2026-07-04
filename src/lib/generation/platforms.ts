import type { Platform } from "@/lib/domain/enums";

export interface PlatformField {
  key: "headline" | "body";
  label: string;
  maxChars: number;
  targetChars: number;
  minChars: number;
  /** Google Search RSA assets are REJECTED if over-length → clamp. Others truncate
   *  at display only → flag (keep the copy, let the user decide). */
  overflow: "clamp" | "flag";
}

export interface PlatformConfig {
  id: Platform;
  label: string;
  fields: [PlatformField, PlatformField]; // [headline, body]
  emojiPolicy: "encouraged" | "sparing" | "none";
  toneGuidance: string;
  formatNotes: string;
}

export const PLATFORMS: Record<Platform, PlatformConfig> = {
  facebook: {
    id: "facebook",
    label: "Facebook",
    fields: [
      { key: "headline", label: "Headline", maxChars: 40, targetChars: 30, minChars: 12, overflow: "flag" },
      { key: "body", label: "Primary text", maxChars: 125, targetChars: 90, minChars: 40, overflow: "flag" },
    ],
    emojiPolicy: "encouraged",
    toneGuidance:
      "Conversational, scroll-stopping feed copy. Lead with one benefit or a curiosity hook. Soft, single CTA.",
    formatNotes:
      "Body is the primary text above the image; the first ~125 characters show before 'See more'. Headline is the bold link headline beneath the image.",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    fields: [
      { key: "headline", label: "Opening line", maxChars: 40, targetChars: 28, minChars: 10, overflow: "flag" },
      { key: "body", label: "Caption", maxChars: 125, targetChars: 100, minChars: 50, overflow: "flag" },
    ],
    emojiPolicy: "encouraged",
    toneGuidance:
      "Visual-first, aspirational, casual. Sensory language. Rhythm via short lines. Light CTA at the end.",
    formatNotes:
      "Instagram has no separate link headline; treat the headline as the bold opening line of the caption. The first ~125 characters show before truncation.",
  },
  google_search: {
    id: "google_search",
    label: "Google Search",
    fields: [
      { key: "headline", label: "Headline (RSA)", maxChars: 30, targetChars: 26, minChars: 8, overflow: "clamp" },
      { key: "body", label: "Description (RSA)", maxChars: 90, targetChars: 82, minChars: 55, overflow: "clamp" },
    ],
    emojiPolicy: "none",
    toneGuidance:
      "Responsive Search Ad. Clear, factual, keyword-aware. Explicit CTA verb. No emoji, no exclamation spam, no superlatives that trigger ad policy (e.g. '#1', 'best ever', 'guaranteed').",
    formatNotes:
      "Headline is a single ~30-char asset that must read as a standalone clause. Description is a complete ~90-char sentence with an explicit call to action.",
  },
  linkedin: {
    id: "linkedin",
    label: "LinkedIn",
    fields: [
      { key: "headline", label: "Headline", maxChars: 70, targetChars: 50, minChars: 15, overflow: "flag" },
      { key: "body", label: "Introductory text", maxChars: 150, targetChars: 120, minChars: 60, overflow: "flag" },
    ],
    emojiPolicy: "sparing",
    toneGuidance:
      "Professional B2B. Outcome- and ROI-oriented, credible, proof-led. No slang. At most one emoji. Professional CTA (e.g. 'See how', 'Book a demo').",
    formatNotes:
      "Introductory text shows ~150 characters before 'see more'. Keep the strongest value claim in the first sentence.",
  },
};
