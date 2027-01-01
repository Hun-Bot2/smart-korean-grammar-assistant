import { normalizeCategory } from './categories';
import { codePointToUtf16Mapper } from './offsets';

export interface RevisionHelp {
  comment?: string;
  ruleArticle?: string;
}

/** One correction, offsets in UTF-16 code units relative to the request text. */
export interface Issue {
  start: number;
  end: number;
  original: string;
  /** Candidate replacements, best first, never equal to `original`. */
  suggestions: string[];
  /** Canonical Bareun category name (see categories.ts). */
  category: string;
  help?: RevisionHelp;
  /** Base form Bareun proposes for the custom dictionary, if any. */
  lemma?: string;
  /** Bareun CustomDictPos name, e.g. POS_NNP. */
  pos?: string;
}

/** What Bareun said about a text, and how much of it that is about. */
export interface Answer {
  issues: Issue[];
  /** End of what Bareun read, in UTF-16 code units. */
  readTo: number;
}

const MAX_SUGGESTIONS = 5;
const MAX_STRING = 2000;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length <= MAX_STRING ? v : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v;
  }
  if (typeof v === 'string' && /^\d+$/.test(v)) {
    return Number(v); // int64 fields may arrive as strings
  }
  return undefined;
}

function pick(o: Obj, camel: string, snake: string): unknown {
  return o[camel] !== undefined ? o[camel] : o[snake];
}

const POS_BY_NUMBER: Record<number, string> = {
  1: 'POS_NNG',
  2: 'POS_NNP',
  3: 'POS_NNG_CARET',
  4: 'POS_VV',
  5: 'POS_VA',
};

/** What the user's plan allows, from Bareun's usage API. */
export interface Usage {
  /** Words that can still be sent in this period, bought ones included. Infinity without a limit. */
  wordsLeft: number;
  requestsPerSecond?: number;
}

/** Undefined if the answer does not say what is left. */
export function parseUsage(json: unknown): Usage | undefined {
  const { quota, limits } = isObj(json) ? json : {};
  if (!isObj(quota)) {
    return undefined;
  }
  const left = quota.limit === null ? Infinity : num(quota.remaining);
  if (left === undefined) {
    return undefined;
  }
  return {
    wordsLeft: Math.max(0, left) + Math.max(0, num(quota.onetime_balance) ?? 0),
    requestsPerSecond: (isObj(limits) && num(limits.rate_limit_per_sec)) || undefined,
  };
}

/**
 * Bareun drops the end of a text that is too long for it. That is no error: the
 * answer looks like one without mistakes, and only this field tells.
 */
export function parseReadTo(json: unknown, requestText: string): number {
  const cut = isObj(json) ? json.truncation : undefined;
  if (!isObj(cut)) {
    return requestText.length;
  }
  // JSON made from protobuf leaves out a zero: no number means nothing was read.
  const codePoints =
    num(pick(cut, 'droppedBeginOffset', 'dropped_begin_offset')) ?? num(pick(cut, 'processedChars', 'processed_chars')) ?? 0;
  return codePointToUtf16Mapper(requestText)(codePoints);
}

/**
 * Parse a CorrectErrorResponse. The body is untrusted input: every field is
 * type-checked, offsets are bounds-checked, and a block whose span does not
 * match the text it claims to cover is dropped rather than misplaced.
 */
export function parseCorrectErrorResponse(json: unknown, requestText: string): Issue[] {
  if (!isObj(json)) {
    return [];
  }
  const blocks = pick(json, 'revisedBlocks', 'revised_blocks');
  if (!Array.isArray(blocks)) {
    return [];
  }
  const helpsRaw = json.helps;
  const helps: Obj = isObj(helpsRaw) ? helpsRaw : {};
  const toUtf16 = codePointToUtf16Mapper(requestText);
  let codePoints = 0;
  for (const _ of requestText) {
    codePoints++;
  }
  const issues: Issue[] = [];

  for (const block of blocks) {
    if (!isObj(block)) {
      continue;
    }
    const revisions = Array.isArray(block.revisions) ? block.revisions.filter(isObj) : [];
    if (revisions.length === 0) {
      continue;
    }
    const origin = isObj(block.origin) ? block.origin : undefined;
    const beginCp = origin ? num(pick(origin, 'beginOffset', 'begin_offset')) ?? 0 : undefined;
    const lengthCp = origin ? num(origin.length) : undefined;
    if (
      beginCp === undefined ||
      lengthCp === undefined ||
      beginCp < 0 ||
      lengthCp <= 0 ||
      beginCp + lengthCp > codePoints
    ) {
      continue; // no length or out of range: drop, never clamp onto unrelated text
    }
    const start = toUtf16(beginCp);
    const end = toUtf16(beginCp + lengthCp);
    if (end < start || end > requestText.length) {
      continue;
    }
    const original = requestText.slice(start, end);
    const claimed = origin ? str(origin.content) : undefined;
    if (claimed !== undefined && claimed !== '' && claimed !== original) {
      continue;
    }

    const candidates = [str(block.revised), ...revisions.map((r) => str(r.revised))].map((c) =>
      // VS Code writes every line end as the document has it. A fix that expects
      // another one would not be recognised afterwards, and be sent again.
      requestText.includes('\r\n') ? c?.replace(/\r?\n/g, '\r\n') : c
    );
    const suggestions: string[] = [];
    for (const c of candidates) {
      if (c !== undefined && c !== original && !suggestions.includes(c)) {
        suggestions.push(c);
      }
    }
    if (suggestions.length === 0) {
      continue;
    }

    const first = revisions[0];
    const helpId = str(pick(first, 'helpId', 'help_id'));
    const helpObj = helpId && isObj(helps[helpId]) ? (helps[helpId] as Obj) : undefined;
    const help: RevisionHelp | undefined = helpObj
      ? {
          comment: str(helpObj.comment),
          ruleArticle: str(pick(helpObj, 'ruleArticle', 'rule_article')),
        }
      : undefined;

    const posRaw = block.pos;
    const pos = typeof posRaw === 'number' ? POS_BY_NUMBER[posRaw] : str(posRaw);

    issues.push({
      start,
      end,
      original,
      suggestions: suggestions.slice(0, MAX_SUGGESTIONS),
      category: normalizeCategory(first.category ?? helpObj?.category),
      help: help && (help.comment || help.ruleArticle) ? help : undefined,
      lemma: str(block.lemma) || undefined,
      pos: pos && pos !== 'POS_UNK' ? pos : undefined,
    });
  }
  return issues;
}
