import * as assert from 'assert';
import { intersectsAny, segmentMarkdown, splitIntoUnits } from '../../src/core/markdown';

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

  it('excludes inline code, URLs, link targets, html', () => {
    const text = '`npm i` 를 실행 https://a.b/c 와 [링크](https://x.y) <b>굵게</b>';
    const seg = segmentMarkdown(text);
    const at = (s: string) => text.indexOf(s);
    assert.ok(intersectsAny(at('npm'), at('npm') + 3, seg.excluded));
    assert.ok(intersectsAny(at('a.b'), at('a.b') + 3, seg.excluded));
    assert.ok(intersectsAny(at('x.y'), at('x.y') + 3, seg.excluded));
    assert.ok(intersectsAny(at('<b>'), at('<b>') + 3, seg.excluded));
    assert.ok(!intersectsAny(at('실행'), at('실행') + 2, seg.excluded));
    assert.ok(!intersectsAny(at('링크'), at('링크') + 2, seg.excluded));
  });
});

describe('splitIntoUnits', () => {
  const units = (text: string, max = 40) =>
    splitIntoUnits(text, segmentMarkdown(text), max).map((u) => text.slice(u.start, u.end));

  it('keeps a short paragraph whole', () => {
    assert.deepStrictEqual(units('짧은 문단이다. 두 문장.\n\n다음 문단.'), ['짧은 문단이다. 두 문장.', '다음 문단.']);
  });

  it('cuts a long paragraph between sentences, packing neighbours up to the limit', () => {
    const p = '오늘은아침부터비가와서 기분이별로였다. 친구를 만났다! 왜 그랬을까? 집에 와서 설겆이를 했다.';
    const got = units(p, 30);
    assert.deepStrictEqual(got, ['오늘은아침부터비가와서 기분이별로였다. 친구를 만났다!', '왜 그랬을까? 집에 와서 설겆이를 했다.']);
    assert.ok(got.every((u) => u.length <= 30));
  });

  it('cuts at line breaks inside a list and never inside inline code', () => {
    const p = '1. 첫 줄은 `a. b` 처럼 코드가 있다\n2. 둘째 줄도 꽤 길게 쓴 문장이다\n3. 셋째 줄';
    const got = units(p, 25);
    assert.ok(got.some((u) => u.includes('`a. b`')), got.join(' | '));
    assert.ok(got.length >= 2, got.join(' | '));
  });

  it('sends a sentence longer than the limit alone rather than cutting a word', () => {
    const long = '가'.repeat(50);
    assert.deepStrictEqual(units(`${long}. 짧다.`, 20), [`${long}.`, '짧다.']);
  });
});
