import { OffsetMapper } from './offsets';

/** A syllable in pieces, ㄷ ㅗ ㅐ instead of 돼: what macOS makes of file names (NFD). */
const IN_PIECES = /[\u1100-\u1112][\u1161-\u1175][\u11A8-\u11C2]?/g;

/**
 * The text with its Hangul in whole syllables, the only form the rules here and
 * Bareun know. It has to come before masking: 비밀번호 in pieces is not seen as
 * a label, and the password after it would be sent. `toOriginal` leads from an
 * offset in the result back to the one in `text`.
 */
export function composeHangul(text: string): { text: string; toOriginal: OffsetMapper } {
  const offsets: number[] = [];
  let next = 0;
  const upTo = (end: number) => {
    while (next <= end) {
      offsets.push(next++);
    }
  };
  const composed = text.replace(IN_PIECES, (syllable, at: number) => {
    upTo(at);
    next = at + syllable.length;
    return syllable.normalize('NFC');
  });
  if (offsets.length === 0) {
    return { text, toOriginal: (offset) => offset };
  }
  upTo(text.length);
  return { text: composed, toOriginal: (offset) => offsets[offset] };
}
