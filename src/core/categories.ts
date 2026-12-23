/**
 * Bareun RevisionCategory (bareun/revision_service.proto). JSON responses carry the
 * enum name; some gateways emit the number, so both are accepted.
 */
const CATEGORY_BY_NUMBER: Record<number, string> = {
  0: 'UNKNOWN',
  1: 'GRAMMER',
  2: 'WORD',
  3: 'SPACING',
  8: 'STANDARD',
  9: 'TYPO',
  10: 'FOREIGN_WORD',
  11: 'CONFUSABLE_WORDS',
  12: 'SENTENCE',
  13: 'CONFIRM',
};

/** Coarse groups used for colour and severity. */
export type CategoryGroup = 'spelling' | 'spacing' | 'vocabulary' | 'other';

export interface CategoryInfo {
  /** Canonical Bareun enum name. */
  name: string;
  /** Short Korean label shown to users. */
  label: string;
  /** One plain sentence saying what is wrong, for people who don't know the rule names. */
  what: string;
  group: CategoryGroup;
}

const INFO: Record<string, Omit<CategoryInfo, 'name'>> = {
  GRAMMER: { label: '맞춤법(어법)', what: '어미나 조사의 형태가 규범과 다릅니다', group: 'spelling' },
  WORD: { label: '맞춤법(단어)', what: '단어의 철자가 틀렸습니다', group: 'spelling' },
  TYPO: { label: '오탈자', what: '글자를 잘못 입력한 것 같습니다', group: 'spelling' },
  SPACING: { label: '띄어쓰기', what: '띄어 쓰거나 붙여 써야 합니다', group: 'spacing' },
  STANDARD: { label: '표준어', what: '표준어가 아닙니다', group: 'vocabulary' },
  FOREIGN_WORD: { label: '외래어 표기', what: '외래어 표기법과 다릅니다', group: 'vocabulary' },
  CONFUSABLE_WORDS: { label: '혼동 단어', what: '비슷한 다른 말과 혼동한 것 같습니다', group: 'vocabulary' },
  SENTENCE: { label: '문장', what: '문장 구성이 어색합니다', group: 'other' },
  CONFIRM: { label: '확인 필요', what: '맞는지 확인이 필요합니다', group: 'other' },
  UNKNOWN: { label: '기타', what: '바른AI가 고칠 곳으로 표시했습니다', group: 'other' },
  /** Found locally, not by Bareun: Korean typed in English keyboard mode. */
  KEYBOARD: { label: '한/영 전환', what: '한/영 전환 없이 입력한 한글 같습니다', group: 'spelling' },
};

export const GROUP_COLOR_ID: Record<CategoryGroup, string> = {
  spelling: 'bkga.spelling',
  spacing: 'bkga.spacing',
  vocabulary: 'bkga.vocabulary',
  other: 'bkga.other',
};

export function normalizeCategory(raw: unknown): string {
  if (typeof raw === 'number') {
    return CATEGORY_BY_NUMBER[raw] ?? 'UNKNOWN';
  }
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'GRAMMAR') {
      return 'GRAMMER';
    }
    if (upper in INFO) {
      return upper;
    }
    if (/^\d+$/.test(upper)) {
      return CATEGORY_BY_NUMBER[Number(upper)] ?? 'UNKNOWN';
    }
  }
  return 'UNKNOWN';
}

export function categoryInfo(raw: unknown): CategoryInfo {
  const name = normalizeCategory(raw);
  return { name, ...INFO[name] };
}
