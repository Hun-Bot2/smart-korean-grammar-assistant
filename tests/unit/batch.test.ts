import * as assert from 'assert';
import { Issue } from '../../src/core/bareunResponse';
import { countChars, countWords, joinTexts, splitIssues } from '../../src/core/batch';

const issue = (start: number, end: number): Issue => ({
  start,
  end,
  original: '',
  suggestions: ['x'],
  category: 'TYPO',
});

describe('batch', () => {
  it('gives each text its own issues and drops one that crosses a separator', () => {
    const batch = joinTexts(['가나다', '라마바']);
    assert.strictEqual(batch.content, '가나다\n\n라마바');
    const split = splitIssues(batch, [issue(0, 2), issue(5, 7), issue(2, 6)]);
    assert.deepStrictEqual(split.map((issues) => issues.map((i) => [i.start, i.end])), [[[0, 2]], [[0, 2]]]);
  });

  it('counts characters as they travel', () => {
    for (const texts of [[], ['가'], ['가 나', '다', '라']]) {
      assert.strictEqual(countChars(texts), joinTexts(texts).content.length);
    }
  });

  it('counts words as Bareun bills them', () => {
    assert.strictEqual(countWords('바른AI는 맞춤법을 검사합니다'), 3); // the example in its billing guide
    assert.strictEqual(countWords(' | 가 |\n\n나 '), 4);
    assert.strictEqual(countWords(''), 0);
  });
});
