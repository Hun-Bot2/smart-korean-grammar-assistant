/** Half-open range of UTF-16 offsets. */
export interface Span {
  start: number;
  end: number;
}

/** Sorted, with overlapping and touching spans joined: the form intersectsAny needs. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) {
      last.end = Math.max(last.end, s.end);
    } else {
      out.push({ start: s.start, end: s.end });
    }
  }
  return out;
}

/** Index of the first of `merged` that ends after `offset` (merged.length if none does). */
export function firstEndingAfter(offset: number, merged: readonly Span[]): number {
  let lo = 0;
  let hi = merged.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (merged[mid].end > offset) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return lo;
}

/** Does [start, end) touch any of `merged`? A zero-length range counts when it sits inside one. */
export function intersectsAny(start: number, end: number, merged: readonly Span[]): boolean {
  const i = firstEndingAfter(start, merged);
  return i < merged.length && merged[i].start < Math.max(end, start + 1);
}
