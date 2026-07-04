import type { BrandVoice } from "@/lib/domain/enums";

export interface VoiceConfig {
  id: BrandVoice;
  label: string;
  guidance: string; // injected verbatim into the system prompt's voice slot
}

export const VOICES: Record<BrandVoice, VoiceConfig> = {
  bold: {
    id: "bold",
    label: "Bold",
    guidance:
      "Voice = BOLD. Confident, direct, high-energy. Lead with the strongest claim. Short, declarative sentences. Active verbs. Create urgency without hype words. Do: assert value plainly, use imperatives. Don't: hedge, ramble, stack adjectives, or make unverifiable superlative claims.",
  },
  friendly: {
    id: "friendly",
    label: "Friendly",
    guidance:
      "Voice = FRIENDLY. Warm, approachable, conversational — like a helpful person, not a brand. Second person ('you'), everyday words, one relatable benefit. Do: sound human, ask a light question, reassure. Don't: use jargon, sound corporate, over-promise, or get saccharine.",
  },
  premium: {
    id: "premium",
    label: "Premium",
    guidance:
      "Voice = PREMIUM. Refined, understated, quality-led. Let the product's craft speak; imply exclusivity rather than shouting it. Measured pacing, precise nouns. Do: emphasize quality, materials, results, restraint. Don't: use slang, emoji-spam, discount-language, or exclamation marks.",
  },
  playful: {
    id: "playful",
    label: "Playful",
    guidance:
      "Voice = PLAYFUL. Witty, light, a little cheeky. Wordplay and unexpected angles welcome; keep it clever, not corny. Do: surprise, use rhythm, wink at the reader. Don't: force puns, punch down, sacrifice clarity for a joke, or use humor that obscures the offer.",
  },
};
