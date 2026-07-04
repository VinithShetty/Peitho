/**
 * Provider abstraction. The app talks ONLY to this interface; implementations
 * (Ollama, Mock, later OpenAI/Anthropic) stay "dumb" — timeout, retry, cost,
 * and schema concerns are layered by `withReliability` + `completeStructured`,
 * never inside the client. That is what makes providers trivially swappable.
 */

export interface ChatMessage {
  /** `system` carries ONLY app-authored instructions. Untrusted brief/variant
   *  text is ALWAYS a `user` turn, never `system` (prompt-injection boundary). */
  role: "system" | "user" | "assistant";
  content: string;
}

export interface Usage {
  tokensIn: number;
  tokensOut: number;
}

export type FinishReason = "stop" | "length" | "timeout" | "error";

export interface LLMResult {
  text: string;
  usage: Usage;
  model: string;
  latencyMs: number;
  /** Server-computed from the rate card × usage. 0 for local Ollama, always present. */
  costUsd: number;
  finishReason: FinishReason;
  /** True when produced by a JSON-repair retry (structured calls only). */
  repaired?: boolean;
}

export interface CompleteParams {
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  /** Hard wall-clock budget for THIS call incl. streaming. */
  timeoutMs: number;
  signal?: AbortSignal;
  model?: string;
  /** Deterministic seed, passed through when the provider supports it (Ollama does). */
  seed?: number;
}

export type StreamChunk =
  | { type: "delta"; text: string }
  | { type: "done"; result: LLMResult };

export interface LLMClient {
  readonly name: "ollama" | "mock" | "openai" | "anthropic";
  readonly defaultModel: string;
  complete(params: CompleteParams): Promise<LLMResult>;
  completeStream(params: CompleteParams): AsyncGenerator<StreamChunk, void, void>;
}

/* ----------------------------- Error taxonomy ----------------------------- */

export type LLMErrorKind =
  | "timeout"
  | "network"
  | "rate_limit"
  | "server"
  | "auth"
  | "bad_request"
  | "schema"
  | "aborted"
  | "unknown";

const RETRYABLE_KINDS: ReadonlySet<LLMErrorKind> = new Set([
  "timeout",
  "network",
  "rate_limit",
  "server",
]);

/** Typed error every layer of the LLM subsystem throws. */
export class LLMError extends Error {
  readonly kind: LLMErrorKind;
  readonly status?: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly cause?: unknown;

  constructor(
    kind: LLMErrorKind,
    message: string,
    opts: { status?: number; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "LLMError";
    this.kind = kind;
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
    this.cause = opts.cause;
    // 'aborted' is deliberately NOT retryable: the caller asked us to stop.
    this.retryable = RETRYABLE_KINDS.has(kind);
  }
}
