import { Issue } from './bareunResponse';
import { Span } from './markdown';

export const BATCH_SEPARATOR = '\n\n';

export interface BatchPart {
  /** Index into the block list given to buildBatches. */
  blockIndex: number;
  /** Offset of the block inside the batch content. */
  offset: number;
  length: number;
}

export interface Batch {
  content: string;
  parts: BatchPart[];
}

/**
 * Pack blocks into as few requests as possible without exceeding maxChars.
 * A single block longer than maxChars goes out alone.
 */
export function buildBatches(texts: readonly string[], maxChars: number): Batch[] {
  const batches: Batch[] = [];
  let current: Batch | undefined;
  texts.forEach((text, blockIndex) => {
    const extra = current ? BATCH_SEPARATOR.length + text.length : text.length;
    if (!current || current.content.length + extra > maxChars) {
      current = { content: '', parts: [] };
      batches.push(current);
    } else {
      current.content += BATCH_SEPARATOR;
    }
    current.parts.push({ blockIndex, offset: current.content.length, length: text.length });
    current.content += text;
  });
  return batches;
}

/** Split a batch of several blocks into two smaller ones (block indexes kept). */
export function splitBatch(batch: Batch, texts: readonly string[]): Batch[] {
  const half = Math.ceil(batch.parts.length / 2);
  return [batch.parts.slice(0, half), batch.parts.slice(half)].map((parts) => {
    const out: Batch = { content: '', parts: [] };
    for (const p of parts) {
      if (out.parts.length > 0) {
        out.content += BATCH_SEPARATOR;
      }
      out.parts.push({ blockIndex: p.blockIndex, offset: out.content.length, length: p.length });
      out.content += texts[p.blockIndex];
    }
    return out;
  });
}

/**
 * Assign issues found in a batch back to their blocks, rebased to block-relative
 * offsets. Issues that touch a separator are dropped.
 */
export function splitBatchIssues(batch: Batch, issues: readonly Issue[]): Map<number, Issue[]> {
  const result = new Map<number, Issue[]>();
  for (const part of batch.parts) {
    result.set(part.blockIndex, []);
  }
  for (const issue of issues) {
    const part = batch.parts.find(
      (p) => issue.start >= p.offset && issue.end <= p.offset + p.length
    );
    if (!part) {
      continue;
    }
    result.get(part.blockIndex)!.push({
      ...issue,
      start: issue.start - part.offset,
      end: issue.end - part.offset,
    });
  }
  return result;
}

export function spanText(text: string, span: Span): string {
  return text.slice(span.start, span.end);
}
