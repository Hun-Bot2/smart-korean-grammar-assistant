import { applyEdits, OffsetEdit } from './textEdits';

/**
 * Korean particles after an English word: "API 를", "HTML를", "JSON로". Which form
 * is right depends on how the word is read aloud, so this speaks up only where
 * every way to read it ends alike: HTML is 에이치티엠엘, but SET is 셋 or 세트.
 */
export interface ParticleSlip extends OffsetEdit {
  original: string;
  /** Written apart from the word, or in the form for another ending. */
  kind: 'apart' | 'form';
  comment: string;
}

/** How a word ends when it is read aloud. ㄹ is a final consonant, but takes 로. */
type Ending = 'vowel' | 'consonant' | 'rieul';

/** Read in more than one way (팟, 파드), or not as the spelling suggests (리드미, 레이텍, 코사인, 킬로그램). */
const UNSURE = /^(?:.*(?:[gp]oo?d|tex|theme)|alert|epoch|mach|zsh|park|resume|readme|acme|anime|cos|tan|lim)$/i;
const UNITS = /^(?:[kcmn]?m|ml|[km]?g|l|px|dB)$/;

const both = (a: Ending | undefined, b: Ending | undefined) => (a === b ? a : undefined);

/** Undefined if there is more than one way to read it. */
function endingOf(word: string): Ending | undefined {
  const last = word.split(/[-./_]/).pop()!;
  if (/[A-Za-z]\d$/.test(last)) {
    return /[245]$/.test(last) ? 'vowel' : undefined; // 투 or 이, 포 or 사, 파이브 or 오
  }
  const part = /(?:[A-Z]+s?|[A-Z]?[a-z]+)$/.exec(last)?.[0];
  if (!part || UNSURE.test(last) || UNSURE.test(part) || UNITS.test(last) || /\d[a-z]$/.test(last)) {
    return undefined;
  }
  const plural = /^([A-Z]{2,})s$/.exec(part); // URLs: 유알엘 or 유알엘스
  if (plural) {
    return both(endingOf(plural[1]), 'vowel');
  }
  const letters = part.toLowerCase();
  if (part.length === 1 || !/[aeiouy]/.test(letters)) {
    return endingOfLetter(letters);
  }
  return /[a-z]/.test(part) ? endingOfWord(letters) : both(endingOfLetter(letters), endingOfWord(letters));
}

/** Spelled out: the name of the last letter. R is 아르 in the dictionary and 알 in most mouths. */
function endingOfLetter(letters: string): Ending | undefined {
  switch (letters.slice(-1)) {
    case 'l':
      return 'rieul';
    case 'm':
    case 'n':
      return 'consonant';
    case 'r':
      return undefined;
    default:
      return 'vowel';
  }
}

/** Read as a word, by its last letters: 스트링, 테이블, 스토리지, 리퀘스트. */
function endingOfWord(letters: string): Ending | undefined {
  if (/(?:l|le)$/.test(letters)) {
    return 'rieul';
  }
  if (/(?:[mn]e?|ng)$/.test(letters)) {
    return 'consonant';
  }
  if (/s$/.test(letters) && !/[aiosu]s$/.test(letters)) {
    return both(endingOfWord(letters.slice(0, -1)), 'vowel'); // files: 파일 or 파일스
  }
  const vowel =
    /[aiouywdfhjsvxz]$|[aeiou]r$|(?:[bcdfghikorsvwxyz]e|ee|[^q]ue)$|[^aeiouty]t$|[lnrs]k$|[lmrs]p$|[nrs]c$/;
  return vowel.test(letters) ? 'vowel' : undefined;
}

/** After a consonant : after a vowel. */
const FORMS: Record<string, string> = { 을: '를', 은: '는', 이: '가', 과: '와' };
const AFTER_VOWEL = new Map(Object.entries(FORMS));
const AFTER_CONSONANT = new Map(Object.entries(FORMS).map(([closed, open]) => [open, closed]));

function rightForm(particle: string, ending: Ending | undefined): string {
  if (!ending) {
    return particle;
  }
  if (/^으?로/.test(particle)) {
    return particle.replace(/^으?로/, ending === 'consonant' ? '으로' : '로');
  }
  if (/^(?:나|란|라는|라고)$/.test(particle)) {
    return ending === 'vowel' ? particle : `이${particle}`;
  }
  const other = (ending === 'vowel' ? AFTER_VOWEL : AFTER_CONSONANT).get(particle[0]);
  return other && /^(?:.|[과와].*)$/.test(particle) ? other + particle.slice(1) : particle;
}

const TO = '으?로(?:서|써|부터|의|는|도|만)?';
const AND = '[과와](?:는|의|도)?';
const ATTACHED = `을|를|은|는|이|가|나|란|라는|라고|${AND}|${TO}`;
/** Nothing else these could be on their own. 이, 만, 한 and 보다 are also words. */
const APART = `을|를|은|는|가|의|도|처럼|까지|부터|에(?:는|도|만|서|서는|서도|서의|게|게는)?|이?라[는고]|이다|이며|이고|입니다|${AND}|${TO}`;

/**
 * word, closing ** or quote, particle. Not the s in `item`s, whose word nobody
 * here can see. A word is taken from its beginning only, or a page of a.a.a.a
 * would take minutes.
 */
const AFTER_ENGLISH = new RegExp(
  '(?<![A-Za-z0-9_$@#%&\\\\`)}\\]>][-./_]?)([A-Za-z][A-Za-z0-9]*(?:[-./_][A-Za-z0-9]+)*)' +
    `(\\*{1,3}|~~|["'”’])?(?:(${ATTACHED})| (${APART}))(?![가-힣A-Za-z0-9])`,
  'g'
);

export function findParticleSlips(text: string): ParticleSlip[] {
  const found: ParticleSlip[] = [];
  for (const m of text.matchAll(AFTER_ENGLISH)) {
    const [original, word, mark = '', attached, apart] = m;
    const particle = attached ?? apart;
    // "…"라는 quotes, whatever the last word sounds like.
    const quoted = /["'”’]/.test(mark) && /^이?라/.test(particle);
    const ending = quoted ? undefined : endingOf(word);
    const right = rightForm(particle, ending);
    if (apart || right !== particle) {
      found.push({
        start: m.index!,
        end: m.index! + original.length,
        original,
        text: word + mark + right,
        kind: right === particle ? 'apart' : 'form',
        comment: [
          apart && '조사는 영어 단어 뒤에도 붙여 씁니다.',
          right !== particle && `${ENDS[ending!]} 말 뒤의 조사는 '${right}'입니다.`,
        ]
          .filter(Boolean)
          .join(' '),
      });
    }
  }
  return found;
}

const ENDS: Record<Ending, string> = {
  vowel: '받침 없이 끝나는',
  consonant: '받침으로 끝나는',
  rieul: 'ㄹ 받침으로 끝나는',
};

export function correctParticles(text: string): string {
  return applyEdits(text, findParticleSlips(text));
}
