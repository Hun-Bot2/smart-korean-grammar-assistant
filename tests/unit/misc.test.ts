import * as assert from 'assert';
import { LruCache } from '../../src/core/lru';
import { applyEdits, nonOverlapping } from '../../src/core/textEdits';
import { isDictKey, validateDictWord, validateWord } from '../../src/core/dictionaryWords';

describe('text edits', () => {
  it('applies non-overlapping edits back to front', () => {
    assert.strictEqual(
      applyEdits('안되요 됬다', [
        { start: 0, end: 3, text: '안 돼요' },
        { start: 4, end: 6, text: '됐다' },
      ]),
      '안 돼요 됐다'
    );
  });
  it('drops overlapping edits', () => {
    assert.strictEqual(nonOverlapping([{ start: 0, end: 5, text: 'a' }, { start: 3, end: 6, text: 'b' }]).length, 1);
  });
});

describe('LruCache', () => {
  it('evicts the least recently used entry', () => {
    const c = new LruCache<string, number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    assert.strictEqual(c.get('b'), undefined);
    assert.strictEqual(c.get('a'), 1);
  });
});

describe('dictionary input validation', () => {
  it('rejects junk from command links', () => {
    assert.strictEqual(validateDictWord({}).ok, false);
    assert.strictEqual(validateDictWord('  ').ok, false);
    assert.strictEqual(validateDictWord('a\nb').ok, false);
    assert.strictEqual(validateDictWord('x'.repeat(65)).ok, false);
    assert.deepStrictEqual(validateDictWord(' 바른 '), { ok: true, word: '바른' });
  });
  it('keeps out of the dictionary what Bareun does not take, but lets it be ignored', () => {
    for (const word of ['바른 AI', 'Node.js', '"인용"', '가·나']) {
      assert.strictEqual(validateDictWord(word).ok, false, word);
      assert.strictEqual(validateWord(word).ok, true, word);
    }
    for (const word of ['형태소^분석', 'BKGA-2', '바른AI', 'C++']) {
      assert.strictEqual(validateDictWord(word).ok, true, word);
    }
  });
  it('accepts only known dictionary keys', () => {
    assert.ok(isDictKey('npSet'));
    assert.ok(!isDictKey('__proto__'));
  });
});

describe('what a dictionary word can change', () => {
  const { tracesIn, wordTraces } = require('../../src/core/dictionaryWords');
  const none = { npSet: [], cpSet: [], cpCaretSet: [], vvSet: [], vaSet: [] };
  const concerns = (sets: object, text: string) => tracesIn(text, wordTraces({ ...none, ...sets })).length > 0;

  it('is a sentence the word occurs in, whatever the spacing, ending or case', () => {
    assert.ok(concerns({ npSet: ['바른AI'] }, '바른ai로 검사한다'));
    assert.ok(concerns({ cpSet: ['형태소분석'] }, '형태소 분석을 한다'));
    assert.ok(concerns({ cpCaretSet: ['디지털^인문학'] }, '디지털인문학 수업'));
    assert.ok(concerns({ vvSet: ['카톡하다'] }, '어제 카톡했다'));
    assert.ok(concerns({ vaSet: ['소녀스럽다'] }, '소녀스러운 옷'));
  });

  it('is no other sentence', () => {
    assert.ok(!concerns({ npSet: ['바른AI'], vvSet: ['카톡하다'] }, '오늘은 글을 고친다'));
    assert.ok(!concerns({}, '오늘은 글을 고친다'));
  });

  it('is for a verb of one syllable a sentence with its first consonant, which no ending changes', () => {
    assert.ok(concerns({ vvSet: ['푸다'] }, '물을 퍼 왔다'));
    assert.ok(concerns({ vvSet: ['뜨다'] }, '해가 떴다'));
    assert.ok(!concerns({ vvSet: ['푸다', '뜨다'] }, '오늘은 글을 고친다'));
  });

  it('is for one without -다 a sentence with all of it', () => {
    assert.ok(concerns({ vvSet: ['카톡'] }, '어제 카톡했다'));
    assert.ok(concerns({ vaSet: ['힙'] }, '아주 힙한 곳'));
    assert.ok(!concerns({ vvSet: ['카톡'], vaSet: ['힙'] }, '카드를 학교에 냈다'));
  });

  it('is nothing for what Bareun never gets', () => {
    assert.ok(!concerns({ npSet: ['', ' '], vvSet: [''], cpSet: ['글을 고친다'] }, '오늘은 글을 고친다'));
  });

  it('is unsettled for a minute after a sync, for the words that came or went', () => {
    const { afterSync, unsettledTraces } = require('../../src/core/dictionaryWords');
    const first = afterSync(undefined, 'mine', ['가나', '다라'], 0);
    assert.deepStrictEqual(unsettledTraces(first, 1000), ['가나', '다라']);
    assert.deepStrictEqual(unsettledTraces(first, 60_000), []);
    const removed = afterSync(first, 'mine', ['다라'], 100_000);
    assert.deepStrictEqual(unsettledTraces(removed, 100_001), ['가나']);
    const added = afterSync(removed, 'mine', ['다라', '마바'], 110_000);
    assert.deepStrictEqual(unsettledTraces(added, 110_001), ['마바', '가나'], 'and those of the sync before it');
    assert.deepStrictEqual(unsettledTraces(afterSync(added, 'other', ['다라'], 111_000), 111_001), ['다라']);
    assert.deepStrictEqual(unsettledTraces(undefined, 0), []);
    const assumed = { name: 'mine', assumed: true, traces: ['가나'], at: 0, changed: [] };
    assert.deepStrictEqual(afterSync(assumed, 'mine', ['가나'], 0), { name: 'mine', traces: ['가나'], at: 0, changed: ['가나'] });
  });
});

describe('whether the dictionary is to be synced', () => {
  const { dictionaryContent, needsSync, wordTraces } = require('../../src/core/dictionaryWords');
  const sets = (words: object) => ({ npSet: [], cpSet: [], cpCaretSet: [], vvSet: [], vaSet: [], ...words });
  const sent = (words: object) => ({ name: 'mine', content: dictionaryContent(sets(words)), traces: [], at: 0, changed: [] });

  it('depends on the words, not on their order or on what Bareun does not take', () => {
    const last = sent({ npSet: ['가나', '다라'] });
    assert.ok(!needsSync(last, 'mine', sets({ npSet: ['다라', '가나', '두 낱말'] })));
    assert.ok(needsSync(last, 'mine', sets({ npSet: ['가나'] })), 'one is gone');
    assert.ok(needsSync(last, 'mine', sets({ npSet: ['가나', '다라', '마바'] })), 'one is new');
    assert.ok(needsSync(last, 'mine', sets({ npSet: ['가나'], cpSet: ['다라'] })), 'one is in another dictionary');
  });

  it('is so for words never sent from here, and not without any', () => {
    assert.ok(needsSync(undefined, '', sets({ npSet: ['가나'] })));
    assert.ok(needsSync(sent({ npSet: ['가나'] }), 'other', sets({ npSet: ['가나'] })));
    assert.ok(!needsSync(undefined, '', sets({})));
    assert.ok(needsSync({ name: 'mine', assumed: true, traces: ['가나'], at: 0, changed: [] }, 'mine', sets({})));
  });

  it('goes by the traces for a sync of 1.1.4 or older', () => {
    const words = sets({ npSet: ['가나'], vvSet: ['카톡하다'] });
    const last = { name: 'mine', traces: wordTraces(words), at: 0, changed: [] };
    assert.ok(!needsSync(last, 'mine', words));
    assert.ok(needsSync(last, 'mine', sets({ npSet: ['가나', '다라'], vvSet: ['카톡하다'] })));
  });
});

describe('stripPunctuation', () => {
  it('drops surrounding punctuation only', () => {
    const { stripPunctuation } = require('../../src/core/dictionaryWords');
    assert.strictEqual(stripPunctuation(' 되요. '), '되요');
    assert.strictEqual(stripPunctuation('"글다듬이"'), '글다듬이');
    assert.strictEqual(stripPunctuation('디지털^인문학'), '디지털^인문학');
    assert.strictEqual(stripPunctuation('...'), '');
  });
});

describe('dictionaryCandidate', () => {
  const { dictionaryCandidate } = require('../../src/core/dictionaryWords');
  it('offers nouns Bareun tags with a POS', () => {
    assert.deepStrictEqual(dictionaryCandidate('글다듬이', 'POS_NNG'), { word: '글다듬이', dictKey: 'cpSet' });
    assert.deepStrictEqual(dictionaryCandidate('바른', 'POS_NNP'), { word: '바른', dictKey: 'npSet' });
  });
  it('never offers verb stems or untagged spans', () => {
    assert.strictEqual(dictionaryCandidate('되', 'POS_VV'), undefined);
    assert.strictEqual(dictionaryCandidate('되', 'POS_NNG'), undefined);
    assert.strictEqual(dictionaryCandidate('글다듬이', undefined), undefined);
    assert.strictEqual(dictionaryCandidate(undefined, 'POS_NNG'), undefined);
  });
});

describe('inlineDiff and htmlText', () => {
  const { inlineDiff } = require('../../src/core/diff');
  const { htmlText } = require('../../src/core/escape');
  it('isolates the changed characters', () => {
    assert.deepStrictEqual(inlineDiff('되요.', '돼요.'), { prefix: '', removed: '되', added: '돼', suffix: '요.' });
    assert.deepStrictEqual(inlineDiff('배울수', '배울 수'), { prefix: '배울', removed: '', added: ' ', suffix: '수' });
    assert.deepStrictEqual(inlineDiff('😀되요', '😀돼요'), { prefix: '😀', removed: '되', added: '돼', suffix: '요' });
  });
  it('turns markup into inert entities', () => {
    const out = htmlText('<img onerror=x>[a](command:x) **b**');
    assert.ok(!/[<>\[\]()*]/.test(out));
    assert.ok(out.includes('img'));
    assert.strictEqual(htmlText('되요'), '되요');
  });
});

describe('charDiff', () => {
  const { charDiff } = require('../../src/core/diff');
  it('marks only inserted spaces and changed letters', () => {
    assert.deepStrictEqual(charDiff('이건뭐죠와기찮다', '이건 뭐죠와 기잖다'), [
      { op: 'same', text: '이건' },
      { op: 'ins', text: ' ' },
      { op: 'same', text: '뭐죠와' },
      { op: 'ins', text: ' ' },
      { op: 'same', text: '기' },
      { op: 'del', text: '찮' },
      { op: 'ins', text: '잖' },
      { op: 'same', text: '다' },
    ]);
  });
});

describe('keybindings', () => {
  const pkg = require('../../package.json');
  const keys: string[] = pkg.contributes.keybindings.flatMap((k: any) => [k.key, k.mac].filter(Boolean));
  it('Cmd/Ctrl+K A fires at once: no binding uses another binding as its prefix', () => {
    for (const a of keys) {
      for (const b of keys) {
        assert.ok(!b.startsWith(`${a} `), `'${b}' would make '${a}' wait for another key`);
      }
    }
  });
  it('fix all is Cmd/Ctrl+K A and check is Cmd/Ctrl+K G', () => {
    const by = (cmd: string) => pkg.contributes.keybindings.find((k: any) => k.command === cmd);
    assert.deepStrictEqual([by('bkga.fixAll').mac, by('bkga.fixAll').key], ['cmd+k a', 'ctrl+k a']);
    assert.deepStrictEqual([by('bkga.analyzeDocument').mac, by('bkga.analyzeDocument').key], ['cmd+k g', 'ctrl+k g']);
  });
});
