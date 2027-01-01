import { composeHangul } from './hangul';

export type DictKey = 'npSet' | 'cpSet' | 'cpCaretSet' | 'vvSet' | 'vaSet';

export const DICT_KEYS: readonly DictKey[] = ['npSet', 'cpSet', 'cpCaretSet', 'vvSet', 'vaSet'];

export type DictCategoryMeta = {
  title: string;
  helper: string;
};

export const DICT_CATEGORY_LABELS: Record<DictKey, DictCategoryMeta> = {
  npSet: {
    title: '고유명사 사전',
    helper: '사람, 작품, 제품 이름처럼 한 단어로 된 이름',
  },
  cpSet: {
    title: '복합명사 사전',
    helper: '압수수색처럼 여러 단어를 붙여 쓰는 명사',
  },
  cpCaretSet: {
    title: '복합명사 분리 사전',
    helper: '형태소^분석처럼 띄어 쓸 자리를 ^로 표시한 명사',
  },
  vvSet: {
    title: '동사 사전',
    helper: '카톡하다처럼 새로 생긴 동사',
  },
  vaSet: {
    title: '형용사 사전',
    helper: '힙하다처럼 새로 생긴 형용사',
  },
};

/** Bareun CustomDictPos → the dictionary it belongs in. */
export const DICT_KEY_BY_POS: Record<string, DictKey> = {
  POS_NNP: 'npSet',
  POS_NNG: 'cpSet',
  POS_NNG_CARET: 'cpCaretSet',
  POS_VV: 'vvSet',
  POS_VA: 'vaSet',
};

export function isDictKey(value: unknown): value is DictKey {
  return typeof value === 'string' && (DICT_KEYS as readonly string[]).includes(value);
}

const MAX_WORD_LENGTH = 64;

export type CheckedWord = { ok: true; word: string } | { ok: false; reason: string };

/** Returns a cleaned word, or an error message in Korean. */
export function validateWord(raw: unknown): CheckedWord {
  if (typeof raw !== 'string') {
    return { ok: false, reason: '단어를 읽지 못했습니다.' };
  }
  const word = composeHangul(raw.trim()).text;
  if (!word) {
    return { ok: false, reason: '단어가 비어 있습니다.' };
  }
  if (word.length > MAX_WORD_LENGTH) {
    return { ok: false, reason: `단어는 ${MAX_WORD_LENGTH}자까지 넣을 수 있습니다.` };
  }
  if (/[\u0000-\u001f\u007f]/.test(word)) {
    return { ok: false, reason: '한 줄에 있는 단어만 넣을 수 있습니다.' };
  }
  return { ok: true, word };
}

/** What Bareun does not take in a dictionary word. */
const NOT_IN_DICTIONARY = /[\s'"()[\]｀{}˝‘’“”′″〈〉《》｢「｣」『』【】〔〕<＜>＞≪≫!,.:;·˙‧∙，/／：；․…‥?．？]/;

export function validateDictWord(raw: unknown): CheckedWord {
  const checked = validateWord(raw);
  return checked.ok && NOT_IN_DICTIONARY.test(checked.word)
    ? { ok: false, reason: '공백이나 문장 부호가 있는 단어는 사용자 사전에 넣을 수 없습니다.' }
    : checked;
}

/** '되요.' → '되요': quotes, brackets and sentence punctuation are not part of the word. */
export function stripPunctuation(text: string): string {
  return text.trim().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
}

/**
 * A flagged span worth offering for the dictionary: Bareun gave its base form
 * and tagged it as a noun. Spelling mistakes in verbs and adjectives also carry
 * a lemma ('되요' → '되'), and offering those would only add noise.
 */
export function dictionaryCandidate(
  lemma: string | undefined,
  pos: string | undefined
): { word: string; dictKey: DictKey } | undefined {
  if (!lemma || !pos || !['POS_NNP', 'POS_NNG', 'POS_NNG_CARET'].includes(pos)) {
    return undefined;
  }
  const word = stripPunctuation(lemma);
  if (word.length < 2 || /\s/.test(word)) {
    return undefined;
  }
  return { word, dictKey: DICT_KEY_BY_POS[pos] };
}

export const DOMAIN_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * What has to occur in a text for the dictionary to change Bareun's answer to
 * it: per word its letters without spaces and ^. Of a verb or adjective in -다 the
 * syllable before it changes with the ending (카톡하다, 카톡했다), so that one is
 * left out. If it is the only one, its first consonant is what stays (푸다, 퍼).
 * Words Bareun does not take are left out of the sync, so they change nothing.
 */
export function wordTraces(sets: Record<DictKey, readonly string[]>): string[] {
  const traces = DICT_KEYS.flatMap((key) =>
    sets[key].flatMap((entry) => {
      const checked = validateDictWord(entry);
      if (!checked.ok) {
        return [];
      }
      const letters = checked.word.replace(/\^/g, '').toLowerCase();
      const stem = key === 'vvSet' || key === 'vaSet' ? /^(.+)다$/.exec(letters)?.[1] : undefined;
      return stem ? stem.slice(0, -1) || stem.normalize('NFD').slice(0, 1) : letters;
    })
  );
  return [...new Set(traces)].sort();
}

/** The ㅍ of 푸다, as it stands in a syllable taken to pieces. */
const isConsonant = (trace: string): boolean => /^[\u1100-\u1112]$/.test(trace);

/** The traces that occur in the text, whatever the spacing. */
export function tracesIn(text: string, traces: readonly string[]): string[] {
  const letters = text.replace(/\s/g, '').toLowerCase();
  const inPieces = traces.some(isConsonant) ? letters.normalize('NFD') : '';
  return traces.filter((trace) => (isConsonant(trace) ? inPieces : letters).includes(trace));
}

/** The words of a dictionary as one text, to tell whether two hold the same. Without those Bareun does not take. */
export function dictionaryContent(sets: Record<DictKey, readonly string[]>): string {
  return JSON.stringify(
    DICT_KEYS.map((key) => [...new Set(sets[key].map(validateDictWord).flatMap((c) => (c.ok ? [c.word] : [])))].sort())
  );
}

/** Whether Bareun's copy is another one than these words. Up to 1.1.4 every change was sent at once. */
export function needsSync(
  last: DictionarySync | undefined,
  name: string,
  sets: Record<DictKey, readonly string[]>
): boolean {
  const content = dictionaryContent(sets);
  if (last?.name !== name) {
    return content !== dictionaryContent({ npSet: [], cpSet: [], cpCaretSet: [], vvSet: [], vaSet: [] });
  }
  if (last.assumed) {
    return true;
  }
  return last.content === undefined ? last.traces.join() !== wordTraces(sets).join() : last.content !== content;
}

/** What Bareun was last told about a dictionary. */
export interface DictionarySync {
  name: string;
  /** See dictionaryContent(). Missing in what 1.1.4 and older stored. */
  content?: string;
  /**
   * No sync from this computer: the words that were here before the first change
   * made here. What the dictionary on the server holds is anybody's guess.
   */
  assumed?: boolean;
  /** Of the words it got, see wordTraces(). */
  traces: readonly string[];
  at: number;
  /** Of the words that came or went, now or in a sync just before. */
  changed: readonly string[];
}

/** How long Bareun's servers may take to agree on a new dictionary. */
const SETTLES_MS = 60_000;

export function afterSync(
  last: DictionarySync | undefined,
  name: string,
  traces: readonly string[],
  now: number
): DictionarySync {
  const same = last?.name === name && !last.assumed ? last : undefined;
  const before = same?.traces ?? [];
  const changed = [
    ...traces.filter((trace) => !before.includes(trace)),
    ...before.filter((trace) => !traces.includes(trace)),
    ...unsettledTraces(same, now),
  ];
  return { name, traces, at: now, changed: [...new Set(changed)] };
}

/** Traces of the words for which an answer may still come from an older dictionary. */
export function unsettledTraces(sync: DictionarySync | undefined, now: number): readonly string[] {
  return sync && now - sync.at < SETTLES_MS ? sync.changed : [];
}
