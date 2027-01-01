import * as assert from 'assert';
import { composeHangul } from '../../src/core/hangul';
import { segmentMarkdown } from '../../src/core/markdown';
import { maskText } from '../../src/core/sensitive';

describe('composeHangul', () => {
  it('puts every syllable back together', () => {
    const all = Array.from({ length: 11172 }, (_, i) => String.fromCharCode(0xac00 + i)).join('');
    assert.strictEqual(composeHangul(all.normalize('NFD')).text, all);
  });

  it('leads back to where each character was', () => {
    const text = `🚀 café ${'되요'.normalize('NFD')} 그리고 ${'값'.normalize('NFD')}.`;
    const composed = composeHangul(text);
    assert.strictEqual(composed.text, '🚀 café 되요 그리고 값.');
    for (const word of ['🚀', '되', '되요', '요', '그리고', '값', '.']) {
      const at = composed.text.indexOf(word);
      const original = text.slice(composed.toOriginal(at), composed.toOriginal(at + word.length));
      assert.strictEqual(original.normalize('NFC'), word);
    }
    assert.strictEqual(composed.toOriginal(composed.text.length), text.length);
  });

  it('leaves everything else as it is', () => {
    // é in two characters, and letters that stand alone.
    const text = `cafe\u0301 ㅋㅋ 안녕 😀 \u1100`;
    const composed = composeHangul(text);
    assert.strictEqual(composed.text, text);
    assert.strictEqual(composed.toOriginal(7), 7);
  });

  it('lets masking see the label of a password', () => {
    const { text } = composeHangul('접속 비밀번호: abcd1234 입니다.'.normalize('NFD'));
    const { blocks, hidden } = segmentMarkdown(text, 'markdown');
    assert.strictEqual(maskText(text, blocks[0], hidden), '접속 비밀번호: xxxx0000 입니다.');
  });
});
