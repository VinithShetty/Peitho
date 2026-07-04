import "server-only";
import type {
  CompleteParams,
  FinishReason,
  LLMClient,
  LLMResult,
  StreamChunk,
  Usage,
} from "./types";
import { errorFromResponse } from "./reliability";
import {
  actualCostUsd,
  estimatePromptTokens,
  estimateTokensFromText,
} from "./cost";
import { readSSE } from "./sse-read";

const BASE_URL = process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1";
const DEFAULT_MODEL = process.env.OLLAMA_MODEL ?? "llama3.1";
const API_KEY = process.env.OLLAMA_API_KEY ?? "ollama"; // Ollama ignores it; proxies may want a bearer.

/** Talks to Ollama's OpenAI-compatible endpoint. `complete()` drains the stream
 *  so both paths share one code path and one usage extraction. */
export class OllamaLLMClient implements LLMClient {
  readonly name = "ollama" as const;
  readonly defaultModel = DEFAULT_MODEL;

  async complete(params: CompleteParams): Promise<LLMResult> {
    let done: LLMResult | null = null;
    for await (const chunk of this.completeStream(params)) {
      if (chunk.type === "done") done = chunk.result;
    }
    if (!done) throw new Error("Ollama stream ended without a result frame");
    return done;
  }

  async *completeStream(
    params: CompleteParams,
  ): AsyncGenerator<StreamChunk, void, void> {
    const model = params.model ?? this.defaultModel;
    const startedAt = performance.now();

    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: params.messages,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        seed: params.seed,
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: params.signal,
    });

    if (!res.ok || !res.body) {
      const body = await safeText(res);
      throw errorFromResponse(res.status, body, res.headers.get("retry-after"));
    }

    let text = "";
    let usage: Usage | null = null;
    let finishReason: FinishReason = "stop";

    for await (const evt of readSSE(res.body)) {
      if (evt === "[DONE]") break;
      let json: OpenAIStreamChunk;
      try {
        json = JSON.parse(evt);
      } catch {
        continue; // skip keep-alive / comment lines
      }
      const choice = json.choices?.[0];
      const delta = choice?.delta?.content;
      if (delta) {
        text += delta;
        yield { type: "delta", text: delta };
      }
      if (choice?.finish_reason) finishReason = mapFinish(choice.finish_reason);
      if (json.usage) {
        usage = {
          tokensIn: json.usage.prompt_tokens ?? 0,
          tokensOut: json.usage.completion_tokens ?? 0,
        };
      }
    }

    if (!usage) {
      usage = {
        tokensIn: estimatePromptTokens(params.messages, model),
        tokensOut: estimateTokensFromText(text, model),
      };
    }

    yield {
      type: "done",
      result: {
        text,
        usage,
        model,
        latencyMs: Math.round(performance.now() - startedAt),
        costUsd: actualCostUsd(usage, model),
        finishReason,
      },
    };
  }
}

interface OpenAIStreamChunk {
  choices?: Array<{
    delta?: { content?: string };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}
function mapFinish(r: string): FinishReason {
  return r === "length" ? "length" : "stop";
}
async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}
