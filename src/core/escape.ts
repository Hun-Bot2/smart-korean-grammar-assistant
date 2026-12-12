/** Escape text for inclusion in a (possibly trusted) MarkdownString. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}\[\]()#+\-.!|<>~&:$"']/g, '\\$&').replace(/\r?\n/g, ' ');
}

/** Render text as an inline code span that cannot be broken out of. */
export function inlineCode(text: string): string {
  const flat = text.replace(/\r?\n/g, '⏎');
  if (flat.length === 0) {
    return '`␣`';
  }
  let longest = 0;
  for (const m of flat.matchAll(/`+/g)) {
    longest = Math.max(longest, m[0].length);
  }
  const fence = '`'.repeat(longest + 1);
  return `${fence} ${flat} ${fence}`;
}

/**
 * Text for a MarkdownString with supportHtml: every character that could mean
 * something to Markdown or HTML becomes a numeric entity, so document text can
 * sit inside a <span> without opening a link, tag or emphasis.
 */
export function htmlText(text: string): string {
  return text
    .replace(/\r?\n/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, (c) => `&#x${c.codePointAt(0)!.toString(16)};`);
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
