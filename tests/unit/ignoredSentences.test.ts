import * as assert from 'assert';
import { sentenceId } from '../../src/core/sealedResults';
import { subtract } from '../../src/core/spans';

describe('an ignored sentence', () => {
  it('is known again however its line is wrapped, and not once it was edited', () => {
    const id = sentenceId('그대로 둘 문장이면 되요.');
    assert.strictEqual(sentenceId(' 그대로 둘\n문장이면  되요.'), id);
    assert.notStrictEqual(sentenceId('그대로 둘 문장이면 돼요.'), id);
  });

  it('is stored as something nobody can read', () => {
    assert.match(sentenceId('비밀 일기다.'), /^[\w-]{22}$/);
  });

  it('leaves what stands around it', () => {
    const left = (...ignored: [number, number][]) =>
      subtract({ start: 10, end: 20 }, ignored.map(([start, end]) => ({ start, end }))).map((s) => [s.start, s.end]);
    assert.deepStrictEqual(left(), [[10, 20]]);
    assert.deepStrictEqual(left([0, 5], [25, 30]), [[10, 20]]);
    assert.deepStrictEqual(left([12, 14]), [[10, 12], [14, 20]]);
    assert.deepStrictEqual(left([5, 12], [18, 30]), [[12, 18]]);
    assert.deepStrictEqual(left([10, 15], [15, 20]), []);
    assert.deepStrictEqual(left([0, 30]), []);
  });
});
