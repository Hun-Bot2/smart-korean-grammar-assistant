import { MAX_UNBROKEN_CHARS, MIN_UNIT_CHARS } from '../constants';
import { DocumentKind } from './documentKind';
import { afterOpaqueBlock, LIST_MARKERS, QUOTE, skipFrontMatter, splitLines, unquote } from './markdownLines';
import { mdxCode } from './mdx';
import { sensitiveSpans } from './sensitive';
import { intersectsAny, mergeSpans, Span } from './spans';

export interface Segmentation {
  /** Prose blocks (paragraphs, headings, list runs) worth checking. */
  blocks: Span[];
  /**
   * Parts of blocks that are not prose: inline code, URLs, HTML, math, personal
   * data. Masked before sending and never flagged. Sorted and merged.
   */
  hidden: Span[];
}

const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/;
const RULE = /^ {0,3}([-*_])( *\1){2,} *$/;

/** Columns `text` takes up, tabs stopping at every fourth one. */
function width(text: string): number {
  let columns = 0;
  for (const ch of text) {
    columns += ch === '\t' ? 4 - (columns % 4) : 1;
  }
  return columns;
}

const indentOf = (text: string): number => width(/^[ \t]*/.exec(text)![0]);

/**
 * Comments on one line: where one opens that is still open at the end of the
 * line (or -1), and whether the line holds nothing else.
 */
function readComments(text: string): { openAt: number; blank: boolean } {
  let rest = '';
  let pos = 0;
  const code = text.includes('<!--') ? codeSpans(text) : [];
  for (;;) {
    const at = text.indexOf('<!--', pos);
    if (at === -1) {
      return { openAt: -1, blank: !(rest + text.slice(pos)).trim() };
    }
    if (intersectsAny(at, at + 4, code)) {
      rest += text.slice(pos, at + 4);
      pos = at + 4;
      continue;
    }
    rest += text.slice(pos, at);
    const close = text.indexOf('-->', at + 4);
    if (close === -1) {
      return { openAt: at, blank: !rest.trim() };
    }
    pos = close + 3;
  }
}

/**
 * Split a Markdown document into prose blocks. Code blocks (fenced, indented,
 * <pre>), front matter, $$ math and HTML comments never leave the machine: they
 * are not part of any block. One that is never closed runs to the end of the
 * document, so a typo cannot leak it. The same goes for the code in MDX.
 */
export function segmentMarkdown(text: string, kind: DocumentKind = 'markdown'): Segmentation {
  const code = kind === 'mdx' ? mdxCode(text) : [];
  const lines = splitLines(blankOut(text, code));
  const blocks: Span[] = [];
  let open: Span | undefined;
  /** Content columns of the list items the current line is inside of, outermost first. */
  let lists: number[] = [];
  let wasQuoted = false;
  let i = kind === 'text' ? 0 : skipFrontMatter(lines);

  const flush = () => {
    if (open) {
      blocks.push(open);
      open = undefined;
    }
  };
  const extend = (start: number, end: number) => {
    open ??= { start, end };
    open.end = end;
  };

  while (i < lines.length) {
    const line = lines[i];
    const quoted = QUOTE.test(line.text);

    const next = afterOpaqueBlock(lines, i);
    if (next !== undefined) {
      flush();
      i = next;
      continue;
    }

    const comments = readComments(line.text);
    if (comments.openAt !== -1) {
      if (!comments.blank) {
        extend(line.start, line.start + comments.openAt);
      }
      flush();
      let j = i + 1;
      while (j < lines.length && !lines[j].text.includes('-->')) {
        j++;
      }
      if (j < lines.length) {
        // Go on with what follows the comment on its last line.
        const after = lines[j].text.indexOf('-->') + 3;
        lines[j] = { start: lines[j].start + after, end: lines[j].end, text: lines[j].text.slice(after) };
      }
      i = j;
      continue;
    }

    if (comments.blank || RULE.test(line.text)) {
      flush();
      i++;
      continue;
    }

    const inner = unquote(line.text);
    const indent = indentOf(inner);
    const item = LIST_ITEM.exec(inner);
    if (!open && quoted !== wasQuoted) {
      lists = [];
    }
    wasQuoted = quoted;
    if (!open || item) {
      lists = lists.filter((column) => column <= indent);
    }
    if (kind === 'markdown' && !open && indent >= (lists[lists.length - 1] ?? 0) + 4) {
      i++; // indented code
      continue;
    }
    if (item) {
      lists.push(width(item[0]));
    }

    extend(line.start, line.end);
    i++;
  }
  flush();

  return { blocks, hidden: mergeSpans([...code, ...blocks.flatMap((b) => hiddenIn(text, b))]) };
}

/** Spaces for everything in `spans` but the line breaks, so a line of nothing else ends a paragraph. */
function blankOut(text: string, spans: readonly Span[]): string {
  let out = '';
  let pos = 0;
  for (const { start, end } of spans) {
    out += text.slice(pos, start) + text.slice(start, end).replace(/[^\r\n]/g, ' ');
    pos = end;
  }
  return out + text.slice(pos);
}

const INLINE_PATTERNS: RegExp[] = [
  /<\/?[A-Za-z][^<>]*>/g, // HTML tag
  /\]\(\s{0,9}(?:<[^<>\n]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s{1,9}(?:"[^"\n]*"|'[^'\n]*'))?\s{0,9}\)/g, // link / image destination
  /^ {0,3}\[[^\]\n]+\]:[ \t]*\S.*$/gm, // reference definition
  /\[\^[^\[\]\s]+\]/g, // footnote marker
  /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s<>()\[\]]+/gi, // URL of any scheme, also postgres://user:pass@host
  /\bwww\.[^\s<>()\[\]]+/gi,
  /\$\$[^$]+\$\$/g, // $$math$$ inside a line
  /(?<![\\$\w])\$(?![\s$])[^$\n]*?(?<![\s\\])\$(?![\d$])/g, // $math$, but not "$5와 $10"
];

/** Spans of a block that are not prose. */
function hiddenIn(text: string, block: Span): Span[] {
  const slice = text.slice(block.start, block.end);
  const found: Span[] = [...codeSpans(slice), ...rawHtmlSpans(slice), ...sensitiveSpans(slice)];
  for (const re of INLINE_PATTERNS) {
    for (const m of slice.matchAll(re)) {
      found.push({ start: m.index!, end: m.index! + m[0].length });
    }
  }
  return found.map((s) => ({ start: block.start + s.start, end: block.start + s.end }));
}

/** Inline code: a run of N backticks closed by a run of exactly N. */
function codeSpans(s: string): Span[] {
  const runs = [...s.matchAll(/`+/g)].map((m) => ({ at: m.index!, length: m[0].length }));
  const spans: Span[] = [];
  for (let i = 0; i < runs.length; i++) {
    let close = i + 1;
    while (close < runs.length && runs[close].length !== runs[i].length) {
      close++;
    }
    if (close < runs.length) {
      spans.push({ start: runs[i].at, end: runs[close].at + runs[close].length });
      i = close;
    }
  }
  return spans;
}

/** Comments and code written as HTML, contents included. */
function rawHtmlSpans(s: string): Span[] {
  const spans: Span[] = [];
  const unclosed = new Set<string>(); // looked for once, so a page of openings stays fast
  const open = /<!--|<(code|kbd|samp|tt|var|pre|script|style)\b[^<>]*>/gi;
  for (let m = open.exec(s); m; m = open.exec(s)) {
    const name = m[1]?.toLowerCase() ?? '';
    if (unclosed.has(name)) {
      continue;
    }
    const close = name ? new RegExp(`</${name}\\s*>`, 'gi') : /-->/g;
    close.lastIndex = open.lastIndex;
    if (close.exec(s)) {
      spans.push({ start: m.index, end: close.lastIndex });
      open.lastIndex = close.lastIndex;
    } else {
      unclosed.add(name);
    }
  }
  return spans;
}

/** `# `, `- `, `1. `, `- [ ] ` in front of what a line says. */
const LINE_MARKS = new RegExp(`${LIST_MARKERS.source}(?:\\[[ xX]\\][ \\t]+)?(?:#{1,6}[ \\t]+)?`);
const TABLE_ROW = /^[ \t]*\|/;

/**
 * The stretches of prose in a block: a paragraph, a list item, a heading, a
 * table cell. The marks around them are left out, because Bareun bills whatever
 * stands between two spaces as a word, a lone | or - as well.
 */
function proseRuns(text: string, block: Span, hidden: readonly Span[]): Span[] {
  const runs: Span[] = [];
  let open: Span | undefined;
  for (const line of splitLines(text.slice(block.start, block.end))) {
    const inner = unquote(line.text);
    const start = block.start + line.end - inner.length;
    const end = block.start + line.end;
    if (TABLE_ROW.test(inner)) {
      open = undefined;
      runs.push(...splitAt(text, { start, end }, /(?<!\\)\|/g, hidden));
      continue;
    }
    const marks = LINE_MARKS.exec(inner)![0];
    const heading = marks.includes('#');
    if (open && !heading && !LIST_ITEM.test(inner)) {
      open.end = end; // a wrapped line
      continue;
    }
    const run = { start: start + marks.length, end };
    runs.push(run);
    open = heading ? undefined : run;
  }
  return runs;
}

/** The parts of `span` between the matches of `gap`, trimmed. A match in a hidden part does not count. */
function splitAt(text: string, span: Span, gap: RegExp, hidden: readonly Span[]): Span[] {
  const parts: Span[] = [];
  let from = span.start;
  const add = (to: number) => {
    const part = text.slice(from, to);
    const start = from + part.length - part.trimStart().length;
    const end = start + part.trim().length;
    if (end > start) {
      parts.push({ start, end });
    }
  };
  for (const m of text.slice(span.start, span.end).matchAll(gap)) {
    const at = span.start + m.index!;
    if (!intersectsAny(at, at + m[0].length, hidden)) {
      add(at);
      from = at + m[0].length;
    }
  }
  add(span.end);
  return parts;
}

/** Join neighbours into runs of at most `maxChars`; a longer one stays alone. */
function pack(parts: readonly Span[], maxChars: number): Span[] {
  const out: Span[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last && part.end - last.start <= maxChars) {
      last.end = part.end;
    } else {
      out.push({ ...part });
    }
  }
  return out;
}

/** Join each sentence shorter than `minChars` to the next one, the last to the one before. */
function joinShort(sentences: readonly Span[], minChars: number): Span[] {
  const out: Span[] = [];
  for (const sentence of sentences) {
    const last = out[out.length - 1];
    if (last && last.end - last.start < minChars) {
      last.end = sentence.end;
    } else {
      out.push({ ...sentence });
    }
  }
  const last = out[out.length - 1];
  if (out.length > 1 && last.end - last.start < minChars) {
    out.pop();
    out[out.length - 1].end = last.end;
  }
  return out;
}

/**
 * The space after a sentence: after . ? ! … or 좋아요~, with any closing quote,
 * bracket or emphasis. Not after "12." or "vs.". A space is matched first and
 * what is before it second, or a page of quotes would take minutes.
 */
const SENTENCE_GAP = /\s(?<=(?:[?!。…]|(?<=[가-힣])~|(?<!\d|(?<![A-Za-z])[A-Za-z]{1,3})\.)["'”’)\]*_]*\s)\s*/g;

/** Sentences in the masked text of a piece: short ones travel together. */
export function countSentences(text: string): number {
  return (text.match(SENTENCE_GAP)?.length ?? 0) + 1;
}

/** Every sentence of the prose, a short one as well. */
export function sentenceSpans(text: string, seg: Segmentation): Span[] {
  return seg.blocks
    .flatMap((block) => proseRuns(text, block, seg.hidden))
    .flatMap((run) => splitAt(text, run, SENTENCE_GAP, seg.hidden));
}

/**
 * Split prose blocks into the pieces sent to Bareun, a sentence each. Bareun
 * judges sentence by sentence and results are stored per piece, so an edit
 * costs the sentence it touches and nothing around it.
 *
 * Text without sentence ends is cut at line breaks into runs of at most
 * `maxChars`, and between words where even that leaves a very long one. Never
 * inside a hidden span.
 */
export function splitIntoUnits(text: string, seg: Segmentation, maxChars: number): Span[] {
  const cut = (spans: Span[], limit: number, gap: RegExp) =>
    spans.flatMap((s) => (s.end - s.start <= limit ? [s] : pack(splitAt(text, s, gap, seg.hidden), limit)));
  const sentences = seg.blocks
    .flatMap((block) => proseRuns(text, block, seg.hidden))
    .flatMap((run) => joinShort(splitAt(text, run, SENTENCE_GAP, seg.hidden), MIN_UNIT_CHARS));
  return cut(cut(sentences, maxChars, /\n/g), MAX_UNBROKEN_CHARS, /\s+/g);
}
