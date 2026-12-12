/**
 * Heuristics that suppress known false positives in technical Markdown.
 * Kept from v1 (they were tuned against real user reports) and made pure.
 */
export interface SnippetFilterOptions {
  ignoreEnglish: boolean;
}

export function shouldIgnoreSnippet(
  snippet: string,
  categoryName: string,
  opts: SnippetFilterOptions
): boolean {
  const trimmed = snippet.trim();
  if (!trimmed) {
    return categoryName !== 'SPACING';
  }
  if (opts.ignoreEnglish && isLikelyEnglish(trimmed)) {
    return true;
  }
  if (containsParentheticalList(trimmed)) {
    return true;
  }
  if (categoryName === 'SPACING') {
    if (
      containsShortcutPattern(trimmed) ||
      /[가-힣],[가-힣]/.test(trimmed) ||
      /\b[A-Z0-9]{3,}\b/.test(trimmed)
    ) {
      return true;
    }
  }
  return false;
}

export function isLikelyEnglish(text: string): boolean {
  const cleaned = text.replace(/[`*_#>~.,!?'"()\[\]{}:;+\-=\\/0-9\s]/g, '');
  if (!cleaned || /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(cleaned)) {
    return false;
  }
  return /[A-Za-z]/.test(cleaned);
}

function containsShortcutPattern(text: string): boolean {
  if (!/\b(?:cmd|ctrl|shift|alt|option|enter|esc|tab|space|backspace|delete|del)\b/i.test(text)) {
    return false;
  }
  return /[+(\[]/.test(text);
}

function containsParentheticalList(text: string): boolean {
  const match = /\(([^)]+)\)/.exec(text);
  if (!match || !/[가-힣]/.test(match[1])) {
    return false;
  }
  const parts = match[1].split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 && parts.every((p) => /^[가-힣0-9\s·\-]+$/.test(p));
}
