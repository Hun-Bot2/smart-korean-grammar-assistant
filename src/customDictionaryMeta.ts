export type DictKey = 'npSet' | 'cpSet' | 'cpCaretSet' | 'vvSet' | 'vaSet';

export const DICT_KEYS: readonly DictKey[] = ['npSet', 'cpSet', 'cpCaretSet', 'vvSet', 'vaSet'];

export type DictCategoryMeta = {
  title: string;
  subtitle: string;
  helper: string;
};

export const DICT_CATEGORY_LABELS: Record<DictKey, DictCategoryMeta> = {
  npSet: {
    title: '고유명사 사전',
    subtitle: 'np_set · WORD_LIST',
    helper: '인명, 작품명, 브랜드 등 단일 명사',
  },
  cpSet: {
    title: '복합명사 사전',
    subtitle: 'cp_set · WORD_LIST',
    helper: '여러 단어로 이루어진 복합 명사',
  },
  cpCaretSet: {
    title: '복합명사 분리 사전',
    subtitle: 'cp_caret_set · WORD_LIST_COMPOUND',
    helper: '디지털^인문학처럼 ^로 구분된 복합 명사',
  },
  vvSet: {
    title: '동사 사전',
    subtitle: 'vv_set · WORD_LIST',
    helper: '새로운 동사/용언',
  },
  vaSet: {
    title: '형용사 사전',
    subtitle: 'va_set · WORD_LIST',
    helper: '형용사 및 형용사적 표현',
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

export const MAX_DICT_WORD_LENGTH = 64;

/** Returns a cleaned word, or an error message in Korean. */
export function validateDictWord(raw: unknown): { ok: true; word: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') {
    return { ok: false, reason: '단어 정보가 올바르지 않습니다.' };
  }
  const word = raw.trim();
  if (!word) {
    return { ok: false, reason: '단어가 비어 있습니다.' };
  }
  if (word.length > MAX_DICT_WORD_LENGTH) {
    return { ok: false, reason: `단어는 ${MAX_DICT_WORD_LENGTH}자 이하여야 합니다.` };
  }
  if (/[\u0000-\u001f\u007f]/.test(word)) {
    return { ok: false, reason: '줄바꿈이나 제어 문자는 넣을 수 없습니다.' };
  }
  return { ok: true, word };
}

export const DOMAIN_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
