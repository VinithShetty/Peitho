/**
 * Reads an SSE stream, yielding the `data:` payload of each event (without the
 * `data: ` prefix). Handles multi-line data, CRLF, and comment/keep-alive lines.
 * Used by the Ollama client to parse the provider's streaming response.
 */
export async function* readSSE(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string, void, void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = indexOfDoubleNewline(buf)) !== -1) {
        const rawEvent = buf.slice(0, idx);
        buf = buf.slice(idx).replace(/^(\r?\n){1,2}/, "");
        const data = rawEvent
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trimStart())
          .join("\n");
        if (data) yield data;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function indexOfDoubleNewline(s: string): number {
  const a = s.indexOf("\n\n");
  const b = s.indexOf("\r\n\r\n");
  if (a === -1) return b;
  if (b === -1) return a;
  return Math.min(a, b);
}
