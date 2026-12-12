import * as assert from 'assert';
import { buildBatches, splitBatchIssues } from '../../src/core/batch';
import { Issue } from '../../src/core/bareunResponse';

const issue = (start: number, end: number): Issue => ({
  start,
  end,
  original: '',
  suggestions: ['x'],
  category: 'TYPO',
});

describe('batching', () => {
  it('packs blocks under the size limit', () => {
    const batches = buildBatches(['aaaa', 'bbbb', 'cccc'], 10);
    assert.deepStrictEqual(batches.map((b) => b.content), ['aaaa\n\nbbbb', 'cccc']);
  });

  it('sends an oversized block alone', () => {
    const batches = buildBatches(['a', 'x'.repeat(50), 'b'], 10);
    assert.strictEqual(batches.length, 3);
  });

  it('rebases issues to their block and drops ones crossing a separator', () => {
    const [batch] = buildBatches(['가나다', '라마바'], 100);
    // content: '가나다\n\n라마바'
    const split = splitBatchIssues(batch, [issue(0, 2), issue(5, 7), issue(2, 6)]);
    assert.deepStrictEqual(split.get(0)!.map((i) => [i.start, i.end]), [[0, 2]]);
    assert.deepStrictEqual(split.get(1)!.map((i) => [i.start, i.end]), [[0, 2]]);
  });
});
