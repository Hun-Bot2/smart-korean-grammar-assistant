import { OffsetEdit } from './textEdits';
import { Span } from './spans';

/** One replacement, in offsets of the text before any of the changes. */
export interface TextChange {
  start: number;
  end: number;
  /** Length of the text put in its place. */
  length: number;
}

/**
 * Where [start, end) lies after the changes: moved by what changed before it, or
 * undefined if a change touches it.
 */
export function followSpan(span: Span, changes: readonly TextChange[]): Span | undefined {
  let delta = 0;
  for (const c of changes) {
    if (c.end <= span.start) {
      delta += c.length - (c.end - c.start);
    } else if (c.start < span.end) {
      return undefined;
    }
  }
  return { start: span.start + delta, end: span.end + delta };
}

/** Where each edit's new text lies once all of them are applied. `edits`: sorted, not overlapping. */
export function editedSpans(edits: readonly OffsetEdit[]): Span[] {
  let delta = 0;
  return edits.map((e) => {
    const start = e.start + delta;
    delta += e.text.length - (e.end - e.start);
    return { start, end: start + e.text.length };
  });
}

/** Where `span` lies once the edits are applied, grown over every edit that touches it. */
export function spanAfterEdits(span: Span, edits: readonly OffsetEdit[]): Span {
  let { start, end } = span;
  let before = 0;
  let within = 0;
  for (const e of edits) {
    const growth = e.text.length - (e.end - e.start);
    if (e.end <= span.start) {
      before += growth;
    } else if (e.start < span.end) {
      within += growth;
      start = Math.min(start, e.start);
      end = Math.max(end, e.end);
    }
  }
  return { start: start + before, end: end + before + within };
}
