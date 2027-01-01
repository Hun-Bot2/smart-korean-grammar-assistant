import * as assert from 'assert';
import { findKeyboardSlips } from '../../src/core/keyboardSlips';
import { countSentences, segmentMarkdown, sentenceSpans, splitIntoUnits } from '../../src/core/markdown';
import { intersectsAny } from '../../src/core/spans';

function blocks(text: string): string[] {
  return segmentMarkdown(text).blocks.map((b) => text.slice(b.start, b.end));
}

describe('segmentMarkdown', () => {
  it('splits paragraphs on blank lines', () => {
    assert.deepStrictEqual(blocks('# 제목\n\n첫 문단\n이어짐\n\n둘째'), ['# 제목', '첫 문단\n이어짐', '둘째']);
  });

  it('never includes fenced code, front matter, math or html comments', () => {
    const text = [
      '---',
      'title: 비밀 설정',
      '---',
      '본문',
      '```js',
      'const 안녕 = 1;',
      '```',
      '~~~~',
      '```',
      '코드 안',
      '~~~~',
      '$$',
      'x^2',
      '$$',
      '<!--',
      '메모',
      '-->',
      '끝',
    ].join('\n');
    assert.deepStrictEqual(blocks(text), ['본문', '끝']);
  });

  it('handles CRLF', () => {
    assert.deepStrictEqual(blocks('가\r\n나\r\n\r\n다'), ['가\r\n나', '다']);
  });

  it('treats an unclosed fence as code to EOF (nothing leaks)', () => {
    assert.deepStrictEqual(blocks('문단\n\n```\n코드\n\n더 코드'), ['문단']);
  });

  it('knows code blocks wherever they are written', () => {
    const cases: [string, string[]][] = [
      ['1. 설치\n    ```bash\n    비밀\n    ```\n    계속', ['1. 설치', '    계속']],
      ['- ```\n  비밀\n  ```\n- 다음', ['- 다음']],
      ['> ```\n> 비밀\n> ```\n> 인용', ['> 인용']],
      ['> ```\n> 비밀\n인용 끝', ['인용 끝']],
      ['문단\n\n    비밀 코드\n\n끝', ['문단', '끝']],
      ['- 항목\n\n      비밀 코드\n\n  이어진 문단', ['- 항목', '  이어진 문단']],
      ['<pre>\n비밀\n\n비밀\n</pre>\n끝', ['끝']],
      ['<script>비밀</script>\n끝', ['끝']],
    ];
    for (const [text, expected] of cases) {
      assert.deepStrictEqual(blocks(text), expected, text);
    }
  });

  it('keeps indented prose of a list, and a wrapped line', () => {
    assert.deepStrictEqual(blocks('1. 항목\n\n    같은 항목의 둘째 문단'), ['1. 항목', '    같은 항목의 둘째 문단']);
    assert.deepStrictEqual(blocks('문단이\n      길어서 들여 쓴 줄'), ['문단이\n      길어서 들여 쓴 줄']);
    assert.deepStrictEqual(blocks('- 하나\n    - 둘\n        - 셋'), ['- 하나\n    - 둘\n        - 셋']);
  });

  it('does not take inline code in triple backticks for a fence', () => {
    assert.deepStrictEqual(blocks('```짧은 코드``` 는 이렇게 쓴다\n\n다음 문단'), ['```짧은 코드``` 는 이렇게 쓴다', '다음 문단']);
  });

  it('drops a comment across blank lines, but not the text around it', () => {
    assert.deepStrictEqual(blocks('앞 <!-- 메모\n\n비밀\n--> 뒤\n\n끝'), ['앞 ', ' 뒤', '끝']);
    assert.deepStrictEqual(blocks('`<!--` 로 주석을 연다\n\n다음'), ['`<!--` 로 주석을 연다', '다음']);
    assert.deepStrictEqual(blocks('``<!--`` 로 주석을 연다\n\n다음'), ['``<!--`` 로 주석을 연다', '다음']);
    assert.deepStrictEqual(blocks('`<!--` 뒤의 <!-- 메모\n\n비밀\n-->\n\n끝'), ['`<!--` 뒤의 ', '끝']);
    assert.deepStrictEqual(blocks('따옴표 ` 하나 뒤의 <!-- 메모\n\n비밀\n-->\n\n끝'), ['따옴표 ` 하나 뒤의 ', '끝']);
  });

  it('hides math, HTML code and any URL, and not money', () => {
    const hidden = (text: string) => {
      const seg = segmentMarkdown(text);
      return seg.hidden.map((s) => text.slice(s.start, s.end));
    };
    assert.deepStrictEqual(hidden('식 $x^2 + y$ 은'), ['$x^2 + y$']);
    assert.deepStrictEqual(hidden('$5와 $10 을'), []);
    assert.deepStrictEqual(hidden('<kbd>한글 키</kbd> 를'), ['<kbd>한글 키</kbd>']);
    assert.deepStrictEqual(hidden('postgres://me:pw@db/x 에'), ['postgres://me:pw@db/x']);
    assert.deepStrictEqual(hidden('글 <!-- 메모 --> 끝'), ['<!-- 메모 -->']);
  });

  it('excludes inline code, URLs, link targets, html', () => {
    const text = '`npm i` 를 실행 https://a.b/c 와 [링크](https://x.y) <b>굵게</b>';
    const seg = segmentMarkdown(text);
    const at = (s: string) => text.indexOf(s);
    assert.ok(intersectsAny(at('npm'), at('npm') + 3, seg.hidden));
    assert.ok(intersectsAny(at('a.b'), at('a.b') + 3, seg.hidden));
    assert.ok(intersectsAny(at('x.y'), at('x.y') + 3, seg.hidden));
    assert.ok(intersectsAny(at('<b>'), at('<b>') + 3, seg.hidden));
    assert.ok(!intersectsAny(at('실행'), at('실행') + 2, seg.hidden));
    assert.ok(!intersectsAny(at('링크'), at('링크') + 2, seg.hidden));
  });
});

describe('sentenceSpans', () => {
  it('is every sentence on its own, without the marks and code around it', () => {
    const text = '# 제목\n\n짧다. 그래도 한 문장이다! `a. b` 뒤도\n이어진다.\n\n```\n코드다. 아니다.\n```\n\n- 항목이다.\n\n| 칸 | 둘째 칸이다. 셋 |';
    assert.deepStrictEqual(
      sentenceSpans(text, segmentMarkdown(text)).map((s) => text.slice(s.start, s.end)),
      ['제목', '짧다.', '그래도 한 문장이다!', '`a. b` 뒤도\n이어진다.', '항목이다.', '칸', '둘째 칸이다.', '셋']
    );
  });
});

describe('splitIntoUnits', () => {
  const units = (text: string, max = 120) =>
    splitIntoUnits(text, segmentMarkdown(text), max).map((u) => text.slice(u.start, u.end));

  it('makes every sentence a piece, a short one with its neighbour', () => {
    assert.deepStrictEqual(
      units('오늘은 아침부터 비가 와서 우울했다. 그래도 점심에는 오랜 친구를 만났다! 네. 그래서 기분이 다시 좋아졌을까? 응.'),
      ['오늘은 아침부터 비가 와서 우울했다.', '그래도 점심에는 오랜 친구를 만났다!', '네. 그래서 기분이 다시 좋아졌을까? 응.']
    );
    assert.deepStrictEqual(units('짧은 글. 또.\n\n다음 문단.'), ['짧은 글. 또.', '다음 문단.']);
  });

  it('knows how many sentences are in a piece', () => {
    assert.deepStrictEqual(['네. 그래서 기분이 다시 좋아졌을까? 응.', '한 문장', '2.0 버전. 끝!\n또'].map(countSentences), [3, 1, 3]);
  });

  it('sees the end of a sentence behind quotes and emphasis, not in dates, versions and abbreviations', () => {
    assert.deepStrictEqual(units('**이 문장은 굵게 적은 문장입니다.** 다음 문장은 굵지 않게 적은 문장입니다.'), [
      '**이 문장은 굵게 적은 문장입니다.**',
      '다음 문장은 굵지 않게 적은 문장입니다.',
    ]);
    for (const whole of [
      '이 확장은 지금부터 꼭 한 달 전인 2026. 11. 23. 에 처음 나왔습니다.',
      '두 도구의 차이는 속도 vs. 정확도라고 줄여 말할 수 있습니다.',
      '회의는 별일이 없으면 내일 오후 두 시 ~ 세 시 사이에 합니다.',
    ]) {
      assert.deepStrictEqual(units(whole), [whole]);
    }
  });

  it('leaves out what marks a heading, a list, a task or a table', () => {
    assert.deepStrictEqual(units('## 제목입니다\n- 첫째\n  이어진 줄\n1. 둘째\n- [x] 할 일\n> - 인용 속 항목'), [
      '제목입니다',
      '첫째\n  이어진 줄',
      '둘째',
      '할 일',
      '인용 속 항목',
    ]);
    assert.deepStrictEqual(units('| 명령 | 뜻 |\n|---|:-:|\n| `a | b` 를 | 또는 \\| 기호 |\n표 다음 줄'), [
      '명령',
      '뜻',
      '---',
      ':-:',
      '`a | b` 를',
      '또는 \\| 기호',
      '표 다음 줄',
    ]);
  });

  it('never cuts inside inline code', () => {
    const text = '설정 파일에는 반드시 `첫 줄입니다. 둘째 줄입니다. 셋째 줄` 같은 내용을 적습니다.';
    assert.deepStrictEqual(units(text), [text]);
  });

  it('cuts text without sentence ends at line breaks, and between words only where it has to', () => {
    const lines = [...Array(6).keys()].map((n) => `${n}번째 줄은 마침표 없이 이렇게 적는다`);
    assert.ok(units(lines.join('\n'), 60).every((u) => u.length <= 60 && u.endsWith('적는다')));
    const long = '마침표가 없는 말을 받아 적은 글 '.repeat(100).trim();
    const got = units(long);
    assert.ok(got.every((u) => u.length <= 400) && got.length <= 6, got.map((u) => u.length).join());
    assert.strictEqual(got.join(' '), long);
    assert.deepStrictEqual(units('가'.repeat(500)), ['가'.repeat(500)]);
  });

  it('an edit changes only the piece it is in', () => {
    const said = [...Array(12).keys()].map((n) => `이 문단의 ${n}번째 문장은 서로 다른 내용입니다.`);
    const before = new Set(units(said.join(' ')));
    const changed = (sentences: string[]) => units(sentences.join(' ')).filter((u) => !before.has(u)).length;
    assert.strictEqual(changed(said.map((s, n) => (n === 5 ? s.replace('서로', '모두 서로') : s))), 1);
    assert.strictEqual(changed([...said.slice(0, 3), '새로 끼워 넣은 문장도 하나 있습니다.', ...said.slice(3)]), 1);
    assert.strictEqual(changed(said.filter((_, n) => n !== 4)), 0);
  });
});

describe('speed', () => {
  // Each of these once took time that grew with the square of the length.
  const patterns = ['a', '1-', 'a@a.', '[', '[^', '](a', '<a ', '<code>', '<!--\n', '`a', '$a ', '> ', '- ', 'ab://', 'gktpdy ', '/a', '1 ', '+1 ', 'pw=', 'id a', '. ', '?', '?" ', '"', '* ', '|', '| ', '가 ', '가. '];
  for (const pattern of patterns) {
    it(`reads 200,000 characters of ${JSON.stringify(pattern)} at once`, () => {
      const text = `한글 ${pattern.repeat(Math.ceil(200_000 / pattern.length))}`;
      const started = Date.now();
      const seg = segmentMarkdown(text);
      splitIntoUnits(text, seg, 120);
      seg.blocks.forEach((b) => findKeyboardSlips(text.slice(b.start, b.end)));
      assert.ok(Date.now() - started < 1000, `${Date.now() - started}ms`);
    });
  }
});
