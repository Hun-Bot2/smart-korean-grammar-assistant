import { Cost } from '../check/documentIssues';
import { CategoryGroup, categoryInfo } from '../core/categories';
import { count, seconds } from '../core/numbers';

export const GROUPS: readonly CategoryGroup[] = ['spelling', 'spacing', 'vocabulary', 'other'];

export const GROUP_LABEL: Record<CategoryGroup, string> = {
  spelling: '맞춤법',
  spacing: '띄어쓰기',
  vocabulary: '어휘',
  other: '기타',
};

/** How many issues of each group, groups without any left out. */
export function countByGroup(issues: readonly { category: string }[]): [CategoryGroup, number][] {
  const counts = new Map<CategoryGroup, number>();
  for (const issue of issues) {
    const group = categoryInfo(issue.category).group;
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return GROUPS.filter((g) => counts.has(g)).map((g) => [g, counts.get(g)!]);
}

/** "맞춤법 3 · 띄어쓰기 1" */
export function groupSummary(issues: readonly { category: string }[]): string {
  return countByGroup(issues)
    .map(([group, n]) => `${GROUP_LABEL[group]} ${n}`)
    .join(' · ');
}

/** What a check took: "0.8초 · 340어절 사용, 12,300어절 남음". */
export function effort({ ms, words, wordsLeft = Infinity }: Cost): string {
  const left = wordsLeft < Infinity ? `, ${count(wordsLeft)}어절 남음` : '';
  return `${seconds(ms)} · ${count(words)}어절 사용${left}`;
}

/** A suggestion to read: one that leaves nothing says so. */
export const suggested = (text: string): string => text || '(삭제)';

/** One line, short enough for a menu entry. */
export function preview(text: string, max = 30): string {
  const flat = text.replace(/\s*\r?\n\s*/g, ' ');
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
