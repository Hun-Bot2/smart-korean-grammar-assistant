import * as assert from 'assert';
import { soundSuggestions } from '../../src/core/filters';

/** `text` with the flagged part in ⟦⟧, as in "변수를 ⟦recursive한⟧ 방식으로". */
function shown(text: string, suggestion: string, category = 'SPACING', ignoreEnglish = true, words: string[] = []): string[] {
  const [, before, original, after] = /^(.*)⟦(.*)⟧(.*)$/.exec(text)!;
  const around = { before: /\S*$/.exec(before)![0], after: /^\S*/.exec(after)![0] };
  return soundSuggestions({ original, suggestions: [suggestion], category }, around, ignoreEnglish, words);
}

describe('which corrections are shown', () => {
  describe('in English and Korean mixed', () => {
    it('hides one that only tears an ending off an English word', () => {
      assert.deepStrictEqual(shown('⟦recursive한⟧ 방식', 'recursive 한'), []);
      assert.deepStrictEqual(shown('⟦code로서⟧ 작동한다', 'code 로서'), []);
      assert.deepStrictEqual(shown('⟦template하게⟧ 만든다', 'template 하게'), []);
      assert.deepStrictEqual(shown('값을 ⟦return합니다⟧.', 'return 합니다'), []);
    });

    it('keeps the part of a correction that is right', () => {
      assert.deepStrictEqual(shown('⟦recursive한방식으로⟧ 푼다', 'recursive 한 방식으로'), ['recursive한 방식으로']);
      assert.deepStrictEqual(shown('⟦render할때마다⟧ 바뀐다', 'render 할 때마다'), ['render할 때마다']);
    });

    it('shows spaces that belong there', () => {
      assert.deepStrictEqual(shown('⟦API 를⟧ 부른다', 'API를'), ['API를']);
      assert.deepStrictEqual(shown('⟦HTTP요청⟧을 보낸다', 'HTTP 요청'), ['HTTP 요청']);
      assert.deepStrictEqual(shown('⟦2024년 부터⟧ 쓴다', '2024년부터'), ['2024년부터']);
      assert.deepStrictEqual(shown('⟦1000개이상⟧', '1000개 이상'), ['1000개 이상']);
    });

    it('hides one that changes the English', () => {
      assert.deepStrictEqual(shown('⟦VSCode를⟧ 연다', 'VS Code를', 'TYPO'), []);
      assert.deepStrictEqual(shown('⟦Githib에⟧ 올린다', 'GitHub에', 'TYPO'), []);
      assert.deepStrictEqual(shown('⟦Githib에⟧ 올린다', 'GitHub에', 'TYPO', false), ['GitHub에']);
    });

    it('hides those for English alone, unless the user wants them', () => {
      assert.deepStrictEqual(shown('⟦Hello world⟧', 'Hello, world', 'TYPO'), []);
      assert.deepStrictEqual(shown('⟦Hello world⟧', 'Hello, world', 'TYPO', false), ['Hello, world']);
    });
  });

  it('leaves spaces around brackets, commas and + to the writer', () => {
    assert.deepStrictEqual(shown('⟦선택하여 (Cmd+A)⟧', '선택하여(Cmd + A)'), []);
    assert.deepStrictEqual(shown('⟦피드백,버그⟧', '피드백, 버그'), []);
    assert.deepStrictEqual(shown('⟦[문서](xxxx)를⟧', '[문서] (xxxx)를'), []);
  });

  it('leaves a list in brackets alone', () => {
    assert.deepStrictEqual(shown('⟦분류 (맞춤법, 띄어쓰기)⟧', '분류(맞춤법, 띄어쓰기)', 'GRAMMER'), []);
  });

  it('shows corrections of Korean as they are', () => {
    assert.deepStrictEqual(shown('이러면 ⟦안되요⟧.', '안 돼요'), ['안 돼요']);
    assert.deepStrictEqual(shown('⟦할수⟧ 있다', '할 수'), ['할 수']);
    assert.deepStrictEqual(shown('⟦되요⟧', '돼요', 'GRAMMER'), ['돼요']);
  });

  describe('with words of the user', () => {
    const withWords = (text: string, suggestion: string, ...words: string[]) => shown(text, suggestion, 'TYPO', true, words);

    it('hides one for the word itself, or that changes or splits it', () => {
      assert.deepStrictEqual(withWords('⟦글다듬이로⟧ 쓴다', '글다듬기로', '글다듬이'), []);
      assert.deepStrictEqual(withWords('⟦글다듬이⟧로 쓴다', '글 다듬이', '글다듬이'), []);
      assert.deepStrictEqual(withWords('⟦“바른”⟧ 쓴다', '올바른', '바른'), []);
      assert.deepStrictEqual(withWords('⟦바른으로⟧ 쓴다', '올바른으로', '바른'), []);
    });

    it('shows one for what stands around it', () => {
      assert.deepStrictEqual(withWords('⟦글다듬이을⟧ 쓴다', '글다듬이를', '글다듬이'), ['글다듬이를']);
      assert.deepStrictEqual(withWords('⟦새글다듬이⟧', '새 글다듬이', '글다듬이'), ['새 글다듬이']);
      assert.deepStrictEqual(withWords('이러면 ⟦안되요⟧.', '안 돼요', '글다듬이', '카톡하다'), ['안 돼요']);
    });
  });

  it('shows two suggestions that end up alike once', () => {
    const issue = { original: 'render할때', suggestions: ['render 할 때', 'render할 때'], category: 'SPACING' };
    assert.deepStrictEqual(soundSuggestions(issue, { before: '', after: '' }, true), ['render할 때']);
  });

  it('takes no time over text made to be slow', () => {
    for (const unit of ['a ', '( ', 'a 한', '가(', '+ ', ', ', '(가,']) {
      const original = unit.repeat(5000 / unit.length);
      const started = Date.now();
      soundSuggestions({ original, suggestions: [`${original} `], category: 'SPACING' }, { before: '', after: '' }, true);
      assert.ok(Date.now() - started < 500, `${unit}: ${Date.now() - started}ms`);
    }
  });
});
