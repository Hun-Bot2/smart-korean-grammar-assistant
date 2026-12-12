export interface OffsetEdit {
  start: number;
  end: number;
  text: string;
}

/** Drop edits that overlap an earlier (by start) edit. Returns edits sorted by start. */
export function nonOverlapping<T extends OffsetEdit>(edits: readonly T[]): T[] {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: T[] = [];
  let lastEnd = -1;
  for (const e of sorted) {
    if (e.start < lastEnd) {
      continue;
    }
    out.push(e);
    lastEnd = Math.max(e.end, e.start + (e.start === e.end ? 1 : 0));
  }
  return out;
}

export function applyEdits(text: string, edits: readonly OffsetEdit[]): string {
  let result = text;
  for (const e of nonOverlapping(edits).reverse()) {
    result = result.slice(0, e.start) + e.text + result.slice(e.end);
  }
  return result;
}
