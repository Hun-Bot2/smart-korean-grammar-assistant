/** The parts of Markdown that are read line by line, for core/markdown.ts and core/mdx.ts. */

export interface Line {
  start: number;
  /** End of content, before any \r\n or \n. */
  end: number;
  text: string;
}

export function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let pos = 0;
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos);
    const rawEnd = nl === -1 ? text.length : nl;
    const end = rawEnd > pos && text[rawEnd - 1] === '\r' ? rawEnd - 1 : rawEnd;
    lines.push({ start: pos, end, text: text.slice(pos, end) });
    if (nl === -1) {
      break;
    }
    pos = nl + 1;
  }
  return lines;
}

/** YAML / TOML front matter, only at the very start of the file. Returns the first line after it. */
export function skipFrontMatter(lines: readonly Line[]): number {
  const marker = /^(---|\+\+\+)\s*$/.exec(lines[0].text)?.[1];
  if (!marker) {
    return 0;
  }
  const isClose = marker === '---' ? /^(---|\.\.\.)\s*$/ : /^\+\+\+\s*$/;
  const close = lines.findIndex((l, i) => i > 0 && isClose.test(l.text));
  return close === -1 ? 0 : close + 1;
}

export const QUOTE = /^(?:[ \t]*>[ \t]?)+/;
export const LIST_MARKERS = /^(?:[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)*[ \t]*/;

export const unquote = (text: string): string => text.replace(QUOTE, '');

/**
 * If a block of code, math or raw HTML starts on this line, tells which later
 * line ends it. Markers are recognised at any indentation and inside lists and
 * quotes: `    ```bash` under a list item is code just the same.
 */
function opaqueBlock(line: string): { endsOn: (text: string) => boolean; sameLine: boolean } | undefined {
  const inner = unquote(line);
  const body = inner.slice(LIST_MARKERS.exec(inner)![0].length);

  // ```lang or ~~~lang; "```code```" on one line is inline code, not a fence.
  const fence = /^(`{3,})[^`]*$|^(~{3,})/.exec(body);
  if (fence) {
    const mark = fence[1] ?? fence[2];
    return {
      sameLine: false,
      endsOn: (text) => {
        const t = unquote(text).trim();
        return t.length >= mark.length && t === mark[0].repeat(t.length);
      },
    };
  }
  if (body.startsWith('$$') && !body.slice(2).includes('$$')) {
    return { sameLine: false, endsOn: (text) => text.includes('$$') };
  }
  const html = /^<(pre|script|style|textarea)\b/i.exec(body);
  if (html) {
    const close = `</${html[1].toLowerCase()}>`;
    return { sameLine: true, endsOn: (text) => text.toLowerCase().includes(close) };
  }
  return undefined;
}

/** If a block of code, math or raw HTML starts on line `i`: the number of the line after it. */
export function afterOpaqueBlock(lines: readonly Line[], i: number): number | undefined {
  const block = opaqueBlock(lines[i].text);
  if (!block) {
    return undefined;
  }
  const quoted = QUOTE.test(lines[i].text);
  let j = block.sameLine ? i : i + 1;
  while (j < lines.length && !block.endsOn(lines[j].text)) {
    if (quoted && !QUOTE.test(lines[j].text)) {
      return j; // the quote ended, and the block with it
    }
    j++;
  }
  return j + 1;
}
