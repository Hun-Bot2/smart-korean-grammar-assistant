import * as assert from 'assert';
import { editedSpans, followSpan, spanAfterEdits } from '../../src/core/followEdits';
import { applyEdits } from '../../src/core/textEdits';

const span = (start: number, end: number) => ({ start, end });

describe('followSpan', () => {
  const change = (start: number, end: number, length: number) => ({ start, end, length });
  it('moves with what changes before it', () => {
    assert.deepStrictEqual(followSpan(span(10, 12), [change(0, 0, 3), change(5, 8, 1)]), span(11, 13));
    assert.deepStrictEqual(followSpan(span(10, 12), [change(10, 10, 2)]), span(12, 14), 'typed right in front');
  });
  it('stays when the change is after it, and is gone when touched', () => {
    assert.deepStrictEqual(followSpan(span(10, 12), [change(12, 12, 5)]), span(10, 12));
    assert.strictEqual(followSpan(span(10, 12), [change(11, 11, 1)]), undefined);
    assert.strictEqual(followSpan(span(10, 12), [change(8, 11, 0)]), undefined);
  });
});

describe('spans after a fix', () => {
  const before = '안되요 됬다 그리고 금새';
  const edits = [
    { start: 0, end: 3, text: '안 돼요' },
    { start: 4, end: 6, text: '됐다' },
    { start: 11, end: 13, text: '금세' },
  ];
  const after = applyEdits(before, edits);

  it('finds each new text', () => {
    assert.deepStrictEqual(editedSpans(edits).map((s) => after.slice(s.start, s.end)), ['안 돼요', '됐다', '금세']);
  });
  it('maps an untouched span, and grows one an edit touches', () => {
    const at = before.indexOf('그리고');
    const moved = spanAfterEdits(span(at, at + 3), edits);
    assert.strictEqual(after.slice(moved.start, moved.end), '그리고');
    const grown = spanAfterEdits(span(1, 5), edits);
    assert.strictEqual(after.slice(grown.start, grown.end), '안 돼요 됐다');
  });
});
