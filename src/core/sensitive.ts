import { firstEndingAfter, Span } from './spans';

/** What people write in front of a secret or an account name. */
const LABEL =
  '(?:passw(?:or)?d|passphrase|passcode|pwd|(?<![a-z])(?:pw|id)|secret|token' +
  '|(?:api|access|secret|private|auth)[ _-]?(?:key|token)' +
  '|비밀번호|비번|패스워드|암호|토큰|시크릿|아이디|(?:인증|비밀|보안|액세스|시크릿|api) ?(?:키|번호|코드|토큰))';

/**
 * Personal data and secrets that turn up in ordinary prose. None of it is
 * Korean to correct, so hiding a little too much costs nothing.
 */
const PATTERNS: RegExp[] = [
  // e-mail address
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,}/g,
  // phone number: 010 1234 5678, 02)123-4567, (02) 123-4567, +82 10-1234-5678
  /(?<![\d.])(?:\+\d{1,3}[ .-]?\d{1,3}|0\d{1,2})[ .)-]{1,2}\d{3,4}[ .-]\d{4}(?!\d)/g,
  // resident registration, driver's licence, card and account numbers: 9+ digits in hyphenated groups
  /(?<![\w-])(?=(?:-?\d){9})\d{2,6}(?:-\d{2,8}){1,4}(?![\w-])/g,
  // a card number with spaces, or any long number with nothing between: 01012345678
  /(?<!\d)\d{4} \d{4} \d{4} \d{4}(?!\d)/g,
  /(?<!\d)\d{9,}(?!\d)/g,
  // passport number: M12345678, M123A4567
  /(?<![A-Za-z0-9])[A-Z]\d{3}[A-Z0-9]\d{4}(?![A-Za-z0-9])/g,
  // IP address
  /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.]*\d)/g,
  // path of a file, often with a user name in it: /Users/hong/…, C:\Users\홍길동\…, ~/.ssh/…
  /(?<![\w가-힣./\\-])(?:~|\.{1,2}|[A-Za-z]:)?[\\/][\w.@+-]+(?:[\\/][\w가-힣.@+-]+)+/g,
  // the value after "password:", "비밀번호 =", "ID:" ...
  new RegExp(`${LABEL}["']?\\s{0,3}[:=]\\s{0,3}["']?(?<value>[!-~]{4,})`, 'gi'),
  // and in a sentence, if it has a digit: "비밀번호는 abcd1234입니다"
  new RegExp(`${LABEL}(?:은|는|이|가)?\\s{1,3}["'\`]?(?<value>(?=[!-~]*\\d)[!-~]{4,})`, 'gi'),
];

/** Keys, tokens, hashes: long unbroken runs mixing letters and digits (koba-…, sk-…, ghp_…, JWT). */
const TOKEN = /(?<![A-Za-z0-9_+/=.-])[A-Za-z0-9_+/=.-]{16,}/g;

export function sensitiveSpans(text: string): Span[] {
  const found: Span[] = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const value = m.groups?.value;
      const end = m.index! + m[0].length;
      found.push({ start: value === undefined ? m.index! : end - value.length, end });
    }
  }
  for (const m of text.matchAll(TOKEN)) {
    if (/\d/.test(m[0]) && /[A-Za-z]/.test(m[0])) {
      found.push({ start: m.index!, end: m.index! + m[0].length });
    }
  }
  return found;
}

/**
 * The text of `span` as it may be sent: what `hidden` (merged spans) covers
 * becomes one word of x and 0, and the > in front of a quoted line a space.
 * Length and punctuation stay, so offsets in the answer still fit the document
 * and the sentence keeps its shape.
 */
export function maskText(text: string, span: Span, hidden: readonly Span[]): string {
  let out = '';
  let pos = span.start;
  for (let i = firstEndingAfter(span.start, hidden); i < hidden.length && hidden[i].start < span.end; i++) {
    const from = Math.max(hidden[i].start, pos);
    const to = Math.min(hidden[i].end, span.end);
    out += text.slice(pos, from) + blank(text.slice(from, to));
    pos = to;
  }
  return (out + text.slice(pos, span.end)).replace(/\n[ \t]*>[> \t]*/g, (marks) => marks.replace(/>/g, ' '));
}

function blank(text: string): string {
  return text
    .replace(/[\p{L}\p{M}\s]/gu, (c) => 'x'.repeat(c.length))
    .replace(/\p{N}/gu, (c) => '0'.repeat(c.length));
}
