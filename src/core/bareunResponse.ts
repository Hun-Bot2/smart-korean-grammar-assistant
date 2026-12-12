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
    const lengthCp = origin ? num(origin.length) ?? 0 : undefined;
    if (
      beginCp === undefined ||
      lengthCp === undefined ||
      beginCp < 0 ||
      lengthCp < 0 ||
      beginCp + lengthCp > codePoints
    ) {
      continue; // out of range: drop, never clamp onto unrelated text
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

    const candidates = [str(block.revised), ...revisions.map((r) => str(r.revised))];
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
