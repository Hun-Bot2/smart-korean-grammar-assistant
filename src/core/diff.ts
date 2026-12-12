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

export type DiffPart = { op: 'same' | 'del' | 'ins'; text: string };

/**
 * Character-level LCS diff by code point. Corrections are short (a phrase), so
 * the O(n·m) table is fine; longer inputs fall back to the prefix/suffix diff.
 */
export function charDiff(original: string, suggestion: string): DiffPart[] {
  const a = Array.from(original);
  const b = Array.from(suggestion);
  if (a.length * b.length > 40000) {
    const d = inlineDiff(original, suggestion);
    return merge([
      { op: 'same', text: d.prefix },
      { op: 'del', text: d.removed },
      { op: 'ins', text: d.added },
      { op: 'same', text: d.suffix },
    ]);
  }
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      parts.push({ op: 'same', text: a[i++] });
      j++;
    } else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) {
      parts.push({ op: 'del', text: a[i++] }); // deletions first: '찮' then '잖'
    } else {
      parts.push({ op: 'ins', text: b[j++] });
    }
  }
  return merge(parts);
}

function merge(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  for (const p of parts) {
    if (!p.text) {
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.op === p.op) {
      last.text += p.text;
    } else {
      out.push({ ...p });
    }
  }
  return out;
}
