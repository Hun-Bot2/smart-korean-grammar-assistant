import * as assert from 'assert';
import { findKeyboardSlips, keysToHangul } from '../../src/core/hanEng';

describe('keysToHangul', () => {
  it('composes syllables like a Korean IME', () => {
    assert.strictEqual(keysToHangul('gktpdy'), '하세요');
    assert.strictEqual(keysToHangul('dkssud'), '안녕');
    assert.strictEqual(keysToHangul('rhkswhd'), '관종');
    assert.strictEqual(keysToHangul('dhksfy'), '완료');
    assert.strictEqual(keysToHangul('dlfrdj'), '읽어');
    assert.strictEqual(keysToHangul('rkqt'), '값');
    assert.strictEqual(keysToHangul('Rhc'), '꽃');
  });
  it('rejects English that leaves stray jamo', () => {
    for (const w of ['think', 'string', 'hello', 'test', 'markdown', 'skill', 'html']) {
      assert.strictEqual(keysToHangul(w), undefined, w);
    }
  });
});

describe('findKeyboardSlips', () => {
  const words = (t: string) => findKeyboardSlips(t).map((s) => `${s.original}=${s.hangul}`);
  it('finds slips glued to Hangul or standing alone in Korean prose', () => {
    assert.deepStrictEqual(words('안녕gktpdy이건 뭐죠'), ['gktpdy=하세요']);
    assert.deepStrictEqual(words('오늘 dkssudgktpdy 여러분'), ['dkssudgktpdy=안녕하세요']);
  });
  it('leaves English, identifiers and short words alone', () => {
    assert.deepStrictEqual(words('This is English only.'), []);
    assert.deepStrictEqual(words('설치 후 go 명령을 실행'), []);
    assert.deepStrictEqual(words('파일 foo_bar.dkssud 을 열기'), []);
    assert.deepStrictEqual(words('dkssudgktpdy without Korean'), []);
    assert.deepStrictEqual(words('저장은 Cmd 키로'), []);
  });
});
