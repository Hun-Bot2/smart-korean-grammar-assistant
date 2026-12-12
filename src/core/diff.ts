export interface InlineDiff {
  prefix: string;
  removed: string;
  added: string;
  suffix: string;
}

/**
 * Common prefix/suffix diff by code point, enough to highlight what a single
 * correction changes ('되요.' → '돼요.' highlights 되 → 돼).
 */
export function inlineDiff(original: string, suggestion: string): InlineDiff {
  const a = Array.from(original);
  const b = Array.from(suggestion);
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) {
    p++;
  }
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) {
    s++;
  }
  return {
    prefix: a.slice(0, p).join(''),
    removed: a.slice(p, a.length - s).join(''),
    added: b.slice(p, b.length - s).join(''),
    suffix: a.slice(a.length - s).join(''),
  };
}
