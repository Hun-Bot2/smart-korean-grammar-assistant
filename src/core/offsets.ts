/**
 * Bareun is called with `encoding_type: UTF32`, so every offset it returns counts
 * Unicode code points. VS Code (and JS strings) count UTF-16 code units. The two
 * only agree while the text has no astral characters (emoji, some CJK extensions),
 * so every offset coming back from the API must go through this mapper.
 */
export type OffsetMapper = (codePointOffset: number) => number;

const SURROGATE = /[\uD800-\uDFFF]/;

export function codePointToUtf16Mapper(text: string): OffsetMapper {
  if (!SURROGATE.test(text)) {
    const len = text.length;
    return (cp) => clamp(cp, 0, len);
  }

  const map: number[] = [];
  let utf16 = 0;
  for (const ch of text) {
    map.push(utf16);
    utf16 += ch.length;
  }
  map.push(utf16);
  const last = map.length - 1;
  return (cp) => map[clamp(cp, 0, last)];
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) {
    return min;
  }
  return Math.min(Math.max(Math.trunc(n), min), max);
}
