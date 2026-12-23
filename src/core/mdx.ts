import { afterOpaqueBlock, LIST_MARKERS, skipFrontMatter, splitLines, unquote } from './markdownLines';
import { Span } from './spans';

/** A module line. "import 구문은" is a sentence. */
const MODULE = /^(?:import|export) (?![가-힣])/;
const TAG = /<(?:\/?[A-Za-z_$]|\/?>)/y;
const BLANK_LINE = /\n[ \t]*(?=\r?\n|$)/g;
const BLANK_LINE_HERE = new RegExp(BLANK_LINE.source, 'y');

/**
 * The code in an MDX document: import and export, {expressions} and JSX tags
 * with their attributes. What stands between two tags is prose. Sorted, and
 * outside of code blocks. Code that is never closed runs to the end of the
 * document where it starts a line, or else to the end of its paragraph.
 */
export function mdxCode(text: string): Span[] {
  const lines = splitLines(text);
  const code: Span[] = [];
  let i = skipFrontMatter(lines);
  let pos = lines[i]?.start ?? text.length;
  let paragraphEnd = 0;
  /** Lengths of backtick runs that nothing closes in this paragraph. */
  let unclosed = new Set<number>();

  while (i < lines.length) {
    const line = lines[i];
    if (pos >= line.end && pos > line.start) {
      i++; // inside code that started further up
      continue;
    }
    if (pos <= line.start) {
      pos = line.start;
      const next = afterOpaqueBlock(lines, i);
      if (next !== undefined) {
        i = next;
        pos = lines[i]?.start ?? text.length;
        continue;
      }
      if (MODULE.test(line.text)) {
        pos = endOfCode(text, pos, text.length, 'blank line') ?? text.length;
        code.push({ start: line.start, end: pos });
        continue;
      }
    }
    if (pos >= paragraphEnd) {
      BLANK_LINE.lastIndex = pos;
      paragraphEnd = BLANK_LINE.exec(text)?.index ?? text.length;
      unclosed = new Set();
    }

    const inner = unquote(line.text);
    const first = line.end - inner.length + LIST_MARKERS.exec(inner)![0].length;
    while (pos < line.end) {
      const ch = text[pos];
      TAG.lastIndex = pos;
      if (ch === '\\') {
        pos += 2;
      } else if (ch === '`') {
        pos = afterInlineCode(text, pos, paragraphEnd, unclosed);
      } else if (ch === '{' || (ch === '<' && TAG.test(text))) {
        const limit = pos === first ? text.length : paragraphEnd;
        const end = (ch === '{' ? endOfCode(text, pos, limit, 'bracket') : endOfTag(text, pos, limit)) ?? limit;
        code.push({ start: pos, end });
        pos = end;
      } else {
        pos++;
      }
    }
    if (pos <= line.end) {
      i++;
      pos = lines[i]?.start ?? text.length;
    }
  }
  return code;
}

function afterInlineCode(text: string, from: number, limit: number, unclosed: Set<number>): number {
  const runs = /`+/g;
  runs.lastIndex = from;
  const { length } = runs.exec(text)![0];
  if (!unclosed.has(length)) {
    for (let m = runs.exec(text); m && m.index < limit; m = runs.exec(text)) {
      if (m[0].length === length) {
        return runs.lastIndex;
      }
    }
    unclosed.add(length);
  }
  return from + length;
}

/**
 * Where a tag ends that opens at `from`. A second < before that means it was
 * none, or is not finished: it ends there. Undefined if it reaches `limit`.
 */
function endOfTag(text: string, from: number, limit: number): number | undefined {
  for (let i = from + 1; i < limit; i++) {
    const ch = text[i];
    if (ch === '>') {
      return i + 1;
    }
    if (ch === '<') {
      return i;
    }
    if (ch === '"' || ch === "'") {
      i = text.indexOf(ch, i + 1); // no escapes in JSX, and it may go over several lines
      if (i === -1) {
        return undefined;
      }
    } else if (ch === '{') {
      const end = endOfCode(text, i, limit, 'bracket');
      if (end === undefined) {
        return undefined;
      }
      i = end - 1;
    }
  }
  return undefined;
}

/**
 * Where JavaScript that starts at `from` ends: with the } for its first {, or
 * at the first blank line outside of any bracket. Knows strings, templates and
 * comments, so a } in one of them does not count. Undefined if it reaches `limit`.
 */
function endOfCode(text: string, from: number, limit: number, until: 'bracket' | 'blank line'): number | undefined {
  // Text inside an expression, "좋아요 :)", may hold any bracket but { and }.
  const [opening, closing] = until === 'bracket' ? ['{', '}'] : ['([{', ')]}'];
  const open: ('{' | '`')[] = [];
  for (let i = from; i < limit; i++) {
    const ch = text[i];
    if (ch === '\\') {
      i++;
    } else if (open[open.length - 1] === '`') {
      if (ch === '`') {
        open.pop();
      } else if (ch === '$' && text[i + 1] === '{') {
        open.push('{');
        i++;
      }
    } else if (ch === '`') {
      open.push('`');
    } else if (ch === '"' || ch === "'") {
      i = afterString(text, i) - 1;
    } else if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      if (close === -1) {
        return undefined;
      }
      i = close + 1;
    } else if (ch === '/' && text[i + 1] === '/' && text[i - 1] !== ':') {
      const nl = text.indexOf('\n', i);
      if (nl === -1) {
        return undefined;
      }
      i = nl - 1;
    } else if (opening.includes(ch)) {
      open.push('{');
    } else if (closing.includes(ch)) {
      open.pop();
      if (until === 'bracket' && open.length === 0) {
        return i + 1;
      }
    } else if (until === 'blank line' && ch === '\n' && open.length === 0) {
      BLANK_LINE_HERE.lastIndex = i;
      if (BLANK_LINE_HERE.test(text)) {
        return i;
      }
    }
  }
  return undefined;
}

/** A quote right after a letter, or that nothing closes on its line, is an apostrophe in the text of a tag. */
function afterString(text: string, from: number): number {
  if (/[\w가-힣]/.test(text[from - 1] ?? '')) {
    return from + 1;
  }
  for (let i = from + 1; i < text.length && text[i] !== '\n'; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text[i] === text[from]) {
      return i + 1;
    }
  }
  return from + 1;
}
