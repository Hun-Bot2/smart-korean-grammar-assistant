export interface Span {
  start: number;
  end: number;
}

export interface Segmentation {
  /** Prose blocks (paragraphs, headings, list runs) worth sending to Bareun. */
  blocks: Span[];
  /** Spans inside blocks that must never be flagged (inline code, URLs, HTML...). */
  excluded: Span[];
}

interface Line {
  start: number;
  /** End of content, before any \r\n or \n. */
  end: number;
  text: string;
}

function splitLines(text: string): Line[] {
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

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Split a Markdown document into prose blocks. Fenced code, YAML front matter,
 * $$ math blocks and HTML comment blocks never leave the machine: they are not
 * part of any block.
 */
export function segmentMarkdown(text: string): Segmentation {
  const lines = splitLines(text);
  const blocks: Span[] = [];
  let i = 0;

  // YAML / TOML front matter, only at the very start of the file.
  if (lines.length > 0 && /^(---|\+\+\+)\s*$/.test(lines[0].text)) {
    const marker = lines[0].text.trim();
    const closeRe = marker === '---' ? /^(---|\.\.\.)\s*$/ : /^\+\+\+\s*$/;
    for (let j = 1; j < lines.length; j++) {
      if (closeRe.test(lines[j].text)) {
        i = j + 1;
        break;
      }
    }
  }

  let blockStart = -1;
  let blockEnd = -1;
  const flush = () => {
    if (blockStart !== -1) {
      blocks.push({ start: blockStart, end: blockEnd });
      blockStart = -1;
    }
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.text.trim();

    const fence = FENCE_OPEN.exec(line.text);
    if (fence) {
      flush();
      const ch = fence[1][0];
      const len = fence[1].length;
      const closeRe = new RegExp(`^ {0,3}\\${ch}{${len},}\\s*$`);
      i++;
      while (i < lines.length && !closeRe.test(lines[i].text)) {
        i++;
      }
      i++; // skip closing fence (or run past EOF if unclosed)
      continue;
    }

    if (trimmed === '$$' || (trimmed.startsWith('$$') && !trimmed.slice(2).includes('$$'))) {
      flush();
      i++;
      while (i < lines.length && !lines[i].text.includes('$$')) {
        i++;
      }
      i++;
      continue;
    }

    if (trimmed.startsWith('<!--')) {
      flush();
      let j = i;
      while (j < lines.length && !lines[j].text.includes('-->')) {
        j++;
      }
      i = j + 1;
      continue;
    }

    if (trimmed === '' || /^ {0,3}([-*_])( *\1){2,} *$/.test(line.text)) {
      flush();
      i++;
      continue;
    }

    if (blockStart === -1) {
      blockStart = line.start;
    }
    blockEnd = line.end;
    i++;
  }
  flush();

  const excluded: Span[] = [];
  for (const block of blocks) {
    collectInlineExclusions(text, block, excluded);
  }
  excluded.sort((a, b) => a.start - b.start);
  return { blocks, excluded };
}

const INLINE_PATTERNS: RegExp[] = [
  /<!--[\s\S]*?-->/g, // inline HTML comment
  /<\/?[A-Za-z][^<>]*>/g, // HTML tag
  /<(?:https?:|mailto:)[^<>\s]+>/g, // autolink
  /\]\([^)\s]*(?:\s+"[^"]*")?\)/g, // link / image destination
  /^ {0,3}\[[^\]]+\]:\s*\S.*$/gm, // reference definition
  /\[\^[^\]\s]+\]/g, // footnote marker
  /\bhttps?:\/\/[^\s<>()\[\]]+/gi, // bare URL
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, // email
];

function collectInlineExclusions(text: string, block: Span, out: Span[]): void {
  const slice = text.slice(block.start, block.end);

  // Inline code spans: a run of N backticks closed by a run of exactly N.
  let i = 0;
  while (i < slice.length) {
    if (slice[i] !== '`') {
      i++;
      continue;
    }
    let n = 1;
    while (slice[i + n] === '`') {
      n++;
    }
    const close = findBacktickRun(slice, i + n, n);
    if (close === -1) {
      i += n;
      continue;
    }
    out.push({ start: block.start + i, end: block.start + close + n });
    i = close + n;
  }

  for (const re of INLINE_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(slice))) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      out.push({ start: block.start + m.index, end: block.start + m.index + m[0].length });
    }
  }
}

function findBacktickRun(s: string, from: number, n: number): number {
  let i = from;
  while (i < s.length) {
    const at = s.indexOf('`', i);
    if (at === -1) {
      return -1;
    }
    let len = 1;
    while (s[at + len] === '`') {
      len++;
    }
    if (len === n) {
      return at;
    }
    i = at + len;
  }
  return -1;
}

export function intersectsAny(start: number, end: number, spans: readonly Span[]): boolean {
  // Zero-length issues still count when they sit inside a span.
  const e = end > start ? end : start + 1;
  for (const s of spans) {
    if (s.start >= e) {
      break; // spans are sorted by start
    }
    if (Math.max(s.start, start) < Math.min(s.end, e)) {
      return true;
    }
  }
  return false;
}

/**
 * Split prose blocks into the pieces sent to Bareun. A short block stays whole;
 * a long one is cut between sentences (after . ? ! … and the like, or at a line
 * break) into runs of at most `maxChars`, never inside an excluded span.
 *
 * Bareun's time grows with the number of mistakes in a request, so one dense
 * paragraph sent whole is the slowest part of a check; sentences sent side by
 * side finish together. Results are stored per piece, so editing one sentence
 * of a long paragraph re-sends only that piece.
 */
export function splitIntoUnits(text: string, seg: Segmentation, maxChars: number): Span[] {
  const units: Span[] = [];
  for (const block of seg.blocks) {
    if (block.end - block.start <= maxChars) {
      units.push(block);
      continue;
    }
    // Sentence ends: punctuation (plus closing quotes/brackets) then whitespace, or a newline.
    const cuts: Span[] = [];
    const re = /[.?!。…~]+["'”’)\]]*(?=\s)|(?=\n)/g;
    const body = text.slice(block.start, block.end);
    let from = 0;
    for (let m = re.exec(body); m; m = re.exec(body)) {
      const end = m.index + m[0].length;
      if (m[0].length === 0) {
        re.lastIndex++;
      }
      if (end <= from || intersectsAny(block.start + end - 1, block.start + end + 1, seg.excluded)) {
        continue;
      }
      cuts.push({ start: from, end });
      from = end;
      while (from < body.length && /\s/.test(body[from])) {
        from++;
      }
    }
    if (from < body.length) {
      cuts.push({ start: from, end: body.length });
    }
    // Pack neighbouring sentences up to maxChars (a longer sentence goes alone).
    let current: Span | undefined;
    for (const c of cuts) {
      const trimmedEnd = c.start + body.slice(c.start, c.end).trimEnd().length;
      if (trimmedEnd <= c.start) {
        continue;
      }
      if (current && block.start + trimmedEnd - current.start <= maxChars) {
        current.end = block.start + trimmedEnd;
      } else {
        current = { start: block.start + c.start, end: block.start + trimmedEnd };
        units.push(current);
      }
    }
  }
  return units;
}
