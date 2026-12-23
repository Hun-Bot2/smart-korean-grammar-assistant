import * as assert from 'assert';
import { findKeyboardSlips, keysToHangul } from '../../src/core/keyboardSlips';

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
    assert.deepStrictEqual(words('이건 rnlcksgek. 정말로'), ['rnlcksgek=귀찮다']);
  });

  it('finds everyday words whose keys look English', () => {
    assert.deepStrictEqual(words('모두 dkssud 하고 sodlf 보자'), ['dkssud=안녕', 'sodlf=내일']);
  });

  it('takes short words along when a clear slip is next to them', () => {
    assert.deepStrictEqual(words('오늘 dl sk dkssudgktpdy 라고'), ['dl=이', 'sk=나', 'dkssudgktpdy=안녕하세요']);
    assert.deepStrictEqual(words('오늘 dl sk 라고'), [], 'nothing clear here');
  });

  it('reports where the slip is, also on a later line', () => {
    const text = '첫 줄\n둘째 gktpdy';
    const [slip] = findKeyboardSlips(text);
    assert.strictEqual(text.slice(slip.start, slip.end), 'gktpdy');
  });

  it('never touches English that happens to decode to Hangul', () => {
    for (const w of ('AI SNS DB git Go DNS DM SK DNA fork disk sudo todo form work sort title django slack gitlab ' +
      'cursor check vuejs xhtml amqp rocksdb duckdb chkdsk vhdl vodka autocmd').split(' ')) {
      assert.deepStrictEqual(words(`바른${w}와 ${w} 그리고 ${w}를 쓴다`), [], w);
    }
  });

  it('leaves identifiers, paths and lines without Hangul alone', () => {
    assert.deepStrictEqual(words('This is English only.'), []);
    assert.deepStrictEqual(words('파일 foo_gktpdy, src/gktpdy, gktpdy-1 을 열기'), []);
    assert.deepStrictEqual(words('dkssudgktpdy without Korean'), []);
    assert.deepStrictEqual(words('대문자 GKTPDY 는 그대로'), []);
  });
});
