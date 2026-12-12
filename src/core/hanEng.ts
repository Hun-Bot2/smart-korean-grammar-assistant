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

const HANGUL = /[가-힣]/;

/**
 * Latin runs in Korean prose that read as Korean on the 2-set layout.
 * - Glued to Hangul ("안녕gktpdy"): flagged from two keys.
 * - Standing alone: only lowercase runs of four or more keys, in a line that
 *   already has Hangul, so English words and identifiers are left alone.
 */
export function findKeyboardSlips(text: string): KeyboardSlip[] {
  const found: KeyboardSlip[] = [];
  const run = /[A-Za-z]+/g;
  let m: RegExpExecArray | null;
  while ((m = run.exec(text))) {
    const original = m[0];
    const start = m.index;
    const end = start + original.length;
    if (original.length < 2) {
      continue;
    }
    const before = text[start - 1] ?? '';
    const after = text[end] ?? '';
    const glued = HANGUL.test(before) || HANGUL.test(after);
    if (!glued) {
      if (original.length < 4 || original !== original.toLowerCase()) {
        continue;
      }
      if (/[\w@./:\\-]/.test(before) || /[\w@/:\\-]/.test(after)) {
        continue; // part of an identifier, path, URL or e-mail
      }
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const lineEnd = text.indexOf('\n', end);
      if (!HANGUL.test(text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd))) {
        continue;
      }
    }
    const hangul = keysToHangul(original);
    if (hangul) {
      found.push({ start, end, original, hangul });
    }
  }
  return found;
}
