export interface ExtractorObject {
  raw: string; // the complete `{...}` text for one array element
  index: number; // 0-based position among yielded objects
}

/**
 * Feed streamed chunks; get back complete array-element objects as soon as each
 * closes — so the UI can reveal variant N before variant N+1 has streamed. A
 * small hand-rolled scanner (not a full JSON parser) that tracks string/escape
 * state and object nesting inside the top-level `variants` array.
 */
export class VariantStreamExtractor {
  private buf = "";
  private inArray = false;
  private depth = 0;
  private objStart = -1;
  private inString = false;
  private escaped = false;
  private emitted = 0;
  private scanPos = 0;

  push(chunk: string): ExtractorObject[] {
    this.buf += chunk;
    const out: ExtractorObject[] = [];
    for (let i = this.scanPos; i < this.buf.length; i++) {
      const c = this.buf[i];

      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (c === "\\") this.escaped = true;
        else if (c === '"') this.inString = false;
        continue;
      }
      if (c === '"') {
        this.inString = true;
        continue;
      }

      if (!this.inArray) {
        // First '[' after the substring `"variants"` opens the array.
        if (c === "[" && /"variants"\s*:\s*$/.test(this.buf.slice(Math.max(0, i - 24), i))) {
          this.inArray = true;
        }
        continue;
      }

      if (c === "{") {
        if (this.depth === 0) this.objStart = i;
        this.depth++;
      } else if (c === "}") {
        this.depth--;
        if (this.depth === 0 && this.objStart >= 0) {
          out.push({ raw: this.buf.slice(this.objStart, i + 1), index: this.emitted++ });
          this.objStart = -1;
        }
      } else if (c === "]" && this.depth === 0) {
        this.inArray = false;
      }
    }
    this.scanPos = this.buf.length;
    return out;
  }
}
