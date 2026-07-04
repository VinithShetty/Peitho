import {
  RATE_CARD,
  UNKNOWN_MODEL_PRICE,
  type ModelPrice,
} from "@/lib/config/constants";
import type { ChatMessage, Usage } from "./types";

export function priceFor(model: string): ModelPrice {
  return RATE_CARD[model] ?? UNKNOWN_MODEL_PRICE;
}

export function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Cheap char-based token estimate — deterministic; ONLY for the pre-call cap gate. */
export function estimateTokensFromText(text: string, model: string): number {
  const cpt = priceFor(model).charsPerToken;
  return Math.ceil(text.length / cpt);
}

export function estimatePromptTokens(messages: ChatMessage[], model: string): number {
  // +4 tokens/message for role/formatting overhead (OpenAI-style heuristic).
  return messages.reduce(
    (sum, m) => sum + estimateTokensFromText(m.content, model) + 4,
    3,
  );
}

/** Pre-call cost estimate: known prompt tokens + worst-case output (maxTokens). */
export function estimateCostUsd(
  messages: ChatMessage[],
  maxTokens: number,
  model: string,
): number {
  const p = priceFor(model);
  const tokensIn = estimatePromptTokens(messages, model);
  const inUsd = (tokensIn / 1000) * p.inputPer1k;
  const outUsd = (maxTokens / 1000) * p.outputPer1k;
  return round6(inUsd + outUsd);
}

/** Post-call actual cost from provider-reported usage. */
export function actualCostUsd(usage: Usage, model: string): number {
  const p = priceFor(model);
  const inUsd = (usage.tokensIn / 1000) * p.inputPer1k;
  const outUsd = (usage.tokensOut / 1000) * p.outputPer1k;
  return round6(inUsd + outUsd);
}
