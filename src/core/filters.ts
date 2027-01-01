import { Issue } from './bareunResponse';
import { stripPunctuation } from './dictionaryWords';
import { correctParticles } from './particles';

/** The letters around an issue up to the next space: Bareun may flag only part of a word. */
export interface Surroundings {
  before: string;
  after: string;
}

const HADA =
  '하(?:다|[는고며면게자니던]|기(?:에|를|로|는|도)?|지(?:만|는|도)?|여(?:서|야|도)?|도록|거나|려[고면]|므로|니까|세요|십시오|시[는고]|였(?:다|고|습니다))' +
  '|한(?:다(?:면|는|고)?|지|데)?|할(?:지|까|게|수록)?|함(?:으로써|[은을과에])?|합(?:니다|니까|시다)' +
  '|해(?:서|야|요|도)?|했(?:다|고|던|을|기|으[며나]|지만|는데|는지|습니다)';
const DOEDA =
  '되(?:다|[는고며면게니던]|기(?:에|를|로|는|도)?|지(?:만|는|도)?|어(?:서|야|도)?|도록|거나|려[고면]|므로|었(?:다|고|습니다))' +
  '|된(?:다(?:면|는|고)?|지|데)?|될(?:지|까|수록)?|됨(?:으로써|[은을과에])?|됩(?:니다|니까)' +
  '|돼(?:서|야|요|도)?|됐(?:다|고|던|을|기|으[며나]|지만|는데|는지|습니다)';
const PARTICLES =
  '(?:들)?(?:이|가|을|를|은|는|의|도|만|나|이나|란|이란|처럼|까지|부터|보다|마다|뿐|에(?:게|서)?(?:는|도|만|의)?|으?로(?:서|써|부터)?(?:는|도|만|의)?|[과와](?:는|도|의)?|이?라[는고]|들)';
const COPULA = '입니(?:다|까)|이(?:다|며|고|면|므로|지만|었다|었습니다)|였(?:다|습니다)|인(?:데|지)?|일|임';
const SUFFIXES = '적(?:인|으로|이다|입니다)?|화(?:된|하는|한|할|를|가|된다|합니다|하기)?|용(?:으로|의)?|별(?:로)?|형|식|상|님';

/**
 * A space put in front of something that belongs to the word before it. What is
 * neither Hangul nor a space ends that word: a Latin letter, a digit, a bracket.
 */
const DETACHED = new RegExp(`(?<=([^\\s가-힣])) (?=(${[HADA, DOEDA, PARTICLES, COPULA, SUFFIXES].join('|')})(?![가-힣]))`, 'g');

/**
 * Bareun's rules are made for Korean words. In "recursive한 code로서" or
 * "선택하여 (Cmd+A)" they also flag what was right, so a correction there is
 * judged by what it would change. Returns the suggestions worth showing, best
 * first, in part undone where only a part is wrong. One of the user's own `words`
 * is never wrong, nor is a suggestion that changes it: Bareun may not know it yet.
 */
export function soundSuggestions(
  issue: Pick<Issue, 'original' | 'suggestions' | 'category'>,
  { before, after }: Surroundings,
  ignoreEnglish: boolean,
  words: readonly string[] = []
): string[] {
  const { original, suggestions, category } = issue;
  if ((ignoreEnglish && isEnglish(original)) || containsKoreanList(original) || words.includes(stripPunctuation(original))) {
    return [];
  }
  const written = before + original + after;
  const own = words.filter((word) => written.includes(word));
  const sound = suggestions.flatMap((suggestion) => {
    const revised = before + suggestion + after;
    if (own.some((word) => !keepsWord(written, revised, word))) {
      return [];
    }
    if (ignoreEnglish && englishIn(revised) !== englishIn(written)) {
      return [];
    }
    if (category === 'SPACING' && withoutTaste(revised) === withoutTaste(written)) {
      return [];
    }
    const better = correctParticles(keepAttached(written, revised));
    const fits =
      better.startsWith(before) && better.endsWith(after) && better.length >= before.length + after.length;
    return [fits ? better.slice(before.length, better.length - after.length) : suggestion];
  });
  return [...new Set(sound)].filter((suggestion) => suggestion !== original);
}

/** Whether the word is still there, with nothing new in front of it: 바른 is no longer a word of its own in 올바른. */
function keepsWord(written: string, revised: string, word: string): boolean {
  const at = revised.indexOf(word);
  const ahead = revised.slice(0, Math.max(0, at)).slice(-1);
  return at !== -1 && (!ahead.trim() || ahead === written[written.indexOf(word) - 1]);
}

/** "recursive 한" back to "recursive한", if it was written that way. */
function keepAttached(written: string, revised: string): string {
  return revised.replace(DETACHED, (space, last: string, next: string) => (written.includes(last + next) ? '' : space));
}

/** Without the spaces that are left to the writer: 선택하여 (Cmd + A), 피드백,버그. */
function withoutTaste(text: string): string {
  return text.replace(/\s+(?=[([+])|(?<=[,+])\s+/g, '');
}

/** The English in a text, word by word: VSCode is one word, VS Code two. */
function englishIn(text: string): string {
  return (text.match(/[A-Za-z0-9]+/g) ?? []).filter((word) => /[A-Za-z]/.test(word)).join(' ');
}

const isEnglish = (text: string): boolean => /[A-Za-z]/.test(text) && !/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(text);

/** (맞춤법, 띄어쓰기) */
function containsKoreanList(text: string): boolean {
  const parts = /\(([^)]+)\)/.exec(text)?.[1].split(',').filter((part) => part.trim()) ?? [];
  return parts.length >= 2 && parts.every((part) => /^[가-힣0-9\s·-]+$/.test(part)) && /[가-힣]/.test(parts.join(''));
}
