import * as assert from 'assert';
import { codePointToUtf16Mapper } from '../../src/core/offsets';

describe('codePointToUtf16Mapper', () => {
  it('is identity for BMP-only text (Hangul)', () => {
    const map = codePointToUtf16Mapper('안녕하세요 반갑습니다');
    assert.strictEqual(map(0), 0);
    assert.strictEqual(map(6), 6);
  });

  it('shifts offsets after an emoji (surrogate pair)', () => {
    const text = '🔴 되요';
    const map = codePointToUtf16Mapper(text);
    // code points: 🔴(0) ' '(1) 되(2) 요(3)
    assert.strictEqual(map(2), 3);
    assert.strictEqual(text.slice(map(2), map(4)), '되요');
  });

  it('clamps out-of-range and junk input', () => {
    const map = codePointToUtf16Mapper('😀가');
    assert.strictEqual(map(-5), 0);
    assert.strictEqual(map(99), 3);
    assert.strictEqual(map(NaN), 0);
  });
});
