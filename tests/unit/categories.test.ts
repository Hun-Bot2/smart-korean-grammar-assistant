import * as assert from 'assert';
import { categoryInfo, normalizeCategory } from '../../src/core/categories';

describe('categories', () => {
  it('maps Bareun enum names and numbers', () => {
    assert.strictEqual(normalizeCategory('SPACING'), 'SPACING');
    assert.strictEqual(normalizeCategory(9), 'TYPO');
    assert.strictEqual(normalizeCategory('11'), 'CONFUSABLE_WORDS');
    assert.strictEqual(normalizeCategory('GRAMMAR'), 'GRAMMER');
    assert.strictEqual(normalizeCategory('nonsense'), 'UNKNOWN');
    assert.strictEqual(normalizeCategory(undefined), 'UNKNOWN');
  });

  it('groups TYPO with spelling (v1 showed it as "other" in hovers)', () => {
    assert.strictEqual(categoryInfo('TYPO').group, 'spelling');
    assert.strictEqual(categoryInfo('GRAMMER').group, 'spelling');
    assert.strictEqual(categoryInfo('FOREIGN_WORD').group, 'vocabulary');
    assert.strictEqual(categoryInfo('SPACING').label, '띄어쓰기');
  });

  it('explains every category in one plain sentence', () => {
    for (const name of ['GRAMMER', 'WORD', 'TYPO', 'SPACING', 'STANDARD', 'FOREIGN_WORD', 'CONFUSABLE_WORDS', 'SENTENCE', 'CONFIRM', 'UNKNOWN', 'KEYBOARD', 'no-such']) {
      const what = categoryInfo(name).what;
      assert.ok(what && what.length > 4 && !what.includes('\n'), name);
    }
  });
});

