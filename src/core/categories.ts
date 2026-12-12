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
  group: CategoryGroup;
}

const INFO: Record<string, Omit<CategoryInfo, 'name'>> = {
  GRAMMER: { label: '맞춤법(어법)', group: 'spelling' },
  WORD: { label: '맞춤법(단어)', group: 'spelling' },
  TYPO: { label: '오탈자', group: 'spelling' },
  SPACING: { label: '띄어쓰기', group: 'spacing' },
  STANDARD: { label: '표준어', group: 'vocabulary' },
  FOREIGN_WORD: { label: '외래어 표기', group: 'vocabulary' },
  CONFUSABLE_WORDS: { label: '혼동 단어', group: 'vocabulary' },
  SENTENCE: { label: '문장', group: 'other' },
  CONFIRM: { label: '확인 필요', group: 'other' },
  UNKNOWN: { label: '기타', group: 'other' },
  /** Found locally, not by Bareun: Korean typed in English keyboard mode. */
  KEYBOARD: { label: '한/영 전환', group: 'spelling' },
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
