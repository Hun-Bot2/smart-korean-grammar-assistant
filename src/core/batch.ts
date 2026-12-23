import { Issue } from './bareunResponse';
import { Span } from './spans';

export const BATCH_SEPARATOR = '\n\n';

/** Several texts in one request. */
export interface Batch {
  content: string;
  /** Where each text lies in `content`. */
  parts: Span[];
}

export function joinTexts(texts: readonly string[]): Batch {
  let start = 0;
  const parts = texts.map((text) => {
    const part = { start, end: start + text.length };
    start = part.end + BATCH_SEPARATOR.length;
    return part;
  });
  return { content: texts.join(BATCH_SEPARATOR), parts };
}

/** The issues of each text, in offsets of that text. Issues that touch a separator are dropped. */
export function splitIssues(batch: Batch, issues: readonly Issue[]): Issue[][] {
  return batch.parts.map((part) =>
    issues
      .filter((issue) => issue.start >= part.start && issue.end <= part.end)
      .map((issue) => ({ ...issue, start: issue.start - part.start, end: issue.end - part.start }))
  );
}

/** What Bareun bills: runs of characters between spaces (어절). */
export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}

/** Length of the texts as one request. */
export function countChars(texts: readonly string[]): number {
  const separators = Math.max(0, texts.length - 1) * BATCH_SEPARATOR.length;
  return texts.reduce((n, text) => n + text.length, separators);
}
