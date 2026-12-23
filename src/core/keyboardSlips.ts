import { KEY_PAIRS } from './keyboardTable';

/**
 * Korean typed while the keyboard was still in English mode ("gktpdy" for
 * 하세요). Bareun cannot see these: to it they are just Latin letters. They are
 * found locally, against the standard Korean 2-set (두벌식) layout.
 */

const KEY_TO_JAMO: Record<string, string> = {
  r: 'ㄱ', R: 'ㄲ', s: 'ㄴ', e: 'ㄷ', E: 'ㄸ', f: 'ㄹ', a: 'ㅁ', q: 'ㅂ', Q: 'ㅃ',
  t: 'ㅅ', T: 'ㅆ', d: 'ㅇ', w: 'ㅈ', W: 'ㅉ', c: 'ㅊ', z: 'ㅋ', x: 'ㅌ', v: 'ㅍ', g: 'ㅎ',
  k: 'ㅏ', o: 'ㅐ', i: 'ㅑ', O: 'ㅒ', j: 'ㅓ', p: 'ㅔ', u: 'ㅕ', P: 'ㅖ',
  h: 'ㅗ', y: 'ㅛ', n: 'ㅜ', b: 'ㅠ', m: 'ㅡ', l: 'ㅣ',
};

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ',
  'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const VOWEL_PAIRS: Record<string, string> = {
  'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ',
};
const FINAL_PAIRS: Record<string, string> = {
  'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ',
  'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ',
};

const isVowel = (j: string | undefined): boolean => !!j && MEDIALS.includes(j);
const isConsonant = (j: string | undefined): boolean => !!j && INITIALS.includes(j);

/**
 * Convert Latin keys to Hangul syllables, as a Korean IME would.
 * Returns undefined unless every key ends up inside a complete syllable:
 * a stray jamo means this was probably not Korean at all.
 */
export function keysToHangul(keys: string): string | undefined {
  const jamo: string[] = [];
  for (const ch of keys) {
    const j = KEY_TO_JAMO[ch] ?? KEY_TO_JAMO[ch.toLowerCase()];
    if (!j) {
      return undefined;
    }
    jamo.push(j);
  }

  let out = '';
  let i = 0;
  while (i < jamo.length) {
    const initial = jamo[i];
    if (!isConsonant(initial) || !isVowel(jamo[i + 1])) {
      return undefined;
    }
    i++;
    let medial = jamo[i++];
    const pair = VOWEL_PAIRS[medial + (jamo[i] ?? '')];
    if (pair) {
      medial = pair;
      i++;
    }
    let final = '';
    const c1 = jamo[i];
    if (isConsonant(c1) && !isVowel(jamo[i + 1]) && FINALS.includes(c1)) {
      final = c1;
      i++;
      const c2 = jamo[i];
      const both = FINAL_PAIRS[c1 + (c2 ?? '')];
      if (both && !isVowel(jamo[i + 1])) {
        final = both;
        i++;
      }
    }
    out += String.fromCharCode(
      0xac00 +
        (INITIALS.indexOf(initial) * 21 + MEDIALS.indexOf(medial)) * 28 +
        FINALS.indexOf(final)
    );
  }
  return out || undefined;
}

export interface KeyboardSlip {
  start: number;
  end: number;
  original: string;
  hangul: string;
}

interface Candidate extends KeyboardSlip {
  /** How much more the keys look like Korean than like English. */
  score: number;
  strong: boolean;
}

/**
 * 전체 고치기 rewrites what is found here, so a real English word must not pass:
 * "fork" is also 래가 and "AI" is 먀. Of the 4,111 dictionary words that decode
 * to Hangul, 3 score above STRONG.
 */
const STRONG = 12;
/** Enough for a word right next to a strong one: "rmsid whrma vlrhsgo" is 그냥 조금 피곤해. */
const WEAK = -3;
const MIN_STRONG_KEYS = 4;

/** Everyday words whose keys happen to look like English to the table. */
const COMMON = new Set(
  ('dkssud sksms sodlf clsrn rmsid whrma dlTek rPthr gkrry djaak dkcla wjatla goruf answp qusrud rkTek tlvek ' +
    'dugod dirthr gmlakd rhoscksgek glaemfek woalTek woaldlTek').split(' ')
);

/** Names that look like Korean keys to the table. */
const NAMES = new Set(
  ('amqp cjxl chkdsk cmdb djvu djxl duckduckgo emsdk ghdl rhtml rocksdb tufjs vhdl vodka vuejs xhtml xmlrpc xmlsn ' +
    'xmlto xpdl zhao zmap').split(' ')
);

const HANGUL = /[가-힣]/;
/** Shift makes another letter only on these keys, so any other capital means English. */
const NO_SHIFTED_JAMO = /[A-DF-NSU-VX-Z]/;

const cell = (c: string): number => (c === '^' ? 0 : c.charCodeAt(0) - 96);

function scoreKeys(keys: string): number {
  const w = `^${keys.toLowerCase()}^`;
  let sum = 0;
  for (let i = 0; i + 1 < w.length; i++) {
    sum += KEY_PAIRS[cell(w[i])].charCodeAt(cell(w[i + 1])) - 106;
  }
  return sum;
}

function readCandidate(line: string, start: number, original: string): Candidate | undefined {
  const end = start + original.length;
  if (NO_SHIFTED_JAMO.test(original) || NAMES.has(original.toLowerCase())) {
    return undefined;
  }
  if (/[\w@./:\\-]/.test(line[start - 1] ?? '') || /[\w@/:\\-]/.test(line[end] ?? '')) {
    return undefined; // part of an identifier, path, URL or e-mail
  }
  const hangul = keysToHangul(original);
  if (!hangul) {
    return undefined;
  }
  const score = scoreKeys(original);
  const strong = COMMON.has(original) || (original.length >= MIN_STRONG_KEYS && score > STRONG);
  return { start, end, original, hangul, score, strong };
}

/** Latin words in Korean prose that read as Korean on the 2-set layout. */
export function findKeyboardSlips(text: string): KeyboardSlip[] {
  const found: KeyboardSlip[] = [];
  let lineStart = 0;
  for (const line of text.split('\n')) {
    if (HANGUL.test(line)) {
      for (const group of candidateGroups(line)) {
        if (group.some((c) => c.strong)) {
          for (const c of group.filter((g) => g.strong || g.score > WEAK)) {
            found.push({ start: lineStart + c.start, end: lineStart + c.end, original: c.original, hangul: c.hangul });
          }
        }
      }
    }
    lineStart += line.length + 1;
  }
  return found;
}

/** Candidates of a line, those with one space between them together. */
function candidateGroups(line: string): Candidate[][] {
  const groups: Candidate[][] = [];
  let last: Candidate | undefined;
  for (const m of line.matchAll(/[A-Za-z]{2,}/g)) {
    const c = readCandidate(line, m.index!, m[0]);
    if (c && last && line.slice(last.end, c.start) === ' ') {
      groups[groups.length - 1].push(c);
    } else if (c) {
      groups.push([c]);
    }
    last = c;
  }
  return groups;
}
