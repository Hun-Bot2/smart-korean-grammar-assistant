import * as assert from 'assert';
import { intersectsAny, mergeSpans } from '../../src/core/spans';

const span = (start: number, end: number) => ({ start, end });

describe('spans', () => {
  it('joins overlapping, nested and touching spans', () => {
    assert.deepStrictEqual(mergeSpans([span(8, 9), span(0, 5), span(1, 2), span(5, 6)]), [span(0, 6), span(8, 9)]);
  });

  it('finds an overlap even when a long span started far before', () => {
    const merged = mergeSpans([span(0, 100), span(10, 12), span(200, 210)]);
    assert.ok(intersectsAny(90, 95, merged));
    assert.ok(!intersectsAny(100, 200, merged));
    assert.ok(intersectsAny(199, 201, merged));
    assert.ok(!intersectsAny(0, 5, []));
  });

  it('counts an insertion point inside a span, not one right after it', () => {
    assert.ok(intersectsAny(5, 5, [span(3, 8)]));
    assert.ok(!intersectsAny(8, 8, [span(3, 8)]));
  });
});
