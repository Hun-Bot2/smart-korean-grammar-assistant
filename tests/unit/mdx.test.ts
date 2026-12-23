import * as assert from 'assert';
import { segmentMarkdown, splitIntoUnits } from '../../src/core/markdown';
import { maskText } from '../../src/core/sensitive';

/** What would be sent of an MDX document. */
function sent(text: string): string[] {
  const seg = segmentMarkdown(text, 'mdx');
  return splitIntoUnits(text, seg, 120).map((unit) => maskText(text, unit, seg.hidden));
}

/** `비밀` stands for anything that is code. */
function assertHidden(text: string, prose: string[]): void {
  const all = sent(text);
  assert.ok(!all.join('\n').includes('비밀'), `${text}\n→\n${all.join('\n')}`);
  for (const sentence of prose) {
    assert.ok(all.some((s) => s.includes(sentence)), `${sentence} is missing in\n${all.join('\n')}`);
  }
}

describe('MDX', () => {
  it('never sends import and export', () => {
    assertHidden(
      [
        "import { Tabs } from './비밀'",
        "import x from './비밀2'",
        '',
        '첫 문단이면 되요.',
        '',
        'export const meta = {',
        "  title: '비밀 제목',",
        '',
        '  tags: ["비밀", `비밀 ${비밀}`], // 비밀 }',
        '}',
        '',
        'export function Box({ children }) {',
        '  /* 비밀 } */',
        '',
        '  return <div title="비밀">비밀</div>',
        '}',
        '',
        '끝 문단이면 되요.',
      ].join('\n'),
      ['첫 문단이면 되요.', '끝 문단이면 되요.']
    );
  });

  it('reads a sentence about import as a sentence', () => {
    assert.deepStrictEqual(sent('import 구문은 맨 위에 쓰면 되요.'), ['import 구문은 맨 위에 쓰면 되요.']);
    assert.deepStrictEqual(sent('export한 함수는 어디서나 쓰면 되요.'), ['export한 함수는 어디서나 쓰면 되요.']);
  });

  it('hides expressions and comments, over several lines too', () => {
    assertHidden('이름은 {user.비밀} 이고 {`비밀 ${"}"} 비밀`} 이면 되요.', ['이름은', '이면 되요.']);
    assertHidden('앞 문단은 되요.\n\n{/* 비밀\n\n비밀 } */}\n\n뒤 문단은 되요.', ['앞 문단은 되요.', '뒤 문단은 되요.']);
    assertHidden('{list.map((x) => (\n  <li key="비밀">\n\n    비밀 :) it\'s {비밀}\n  </li>\n))}\n\n뒤 문단은 되요.', ['뒤 문단은 되요.']);
    assertHidden('{ok && <a href="https://a.kr/비밀">https://a.kr/비밀</a>} 뒤는 되요.', ['뒤는 되요.']);
    assertHidden("<Image\n  alt={\n    <b>\n      Fowler's{' '}\n      <a>\n        비밀\n      </a>\n    </b>\n  }\n/>\n\n뒤는 되요.", ['뒤는 되요.']);
    assertHidden('## 제목이면 되요 {#비밀}', ['제목이면 되요']);
  });

  it('hides tags with their attributes and sends the text between them', () => {
    assertHidden(
      [
        '<Tabs items={["비밀", "비밀 > 비밀"]} render={() => <b>비밀</b>}>',
        '    <Tab title="비밀 > 비밀">',
        '        탭 안의 글이면 되요.',
        '    </Tab>',
        '</Tabs>',
        '',
        '<Callout',
        '  type="비밀"',
        '  onClick={() => { 비밀() }}',
        '>',
        '  알림 안의 글이면 되요.',
        '</Callout>',
        '',
        '<>문장 안의 <Badge label="비밀" /> 뒤도 되요.</>',
      ].join('\n'),
      ['탭 안의 글이면 되요.', '알림 안의 글이면 되요.', '뒤도 되요.']
    );
  });

  it('knows front matter, code blocks, inline code, escapes and math', () => {
    assertHidden(
      [
        '---\ntitle: 비밀 {\n---',
        '```jsx\n<비밀 a={\n```',
        '코드 뒤의 글이면 되요. `{` 와 `<b` 뒤도 되요.',
        '\\{ 뒤와 \\< 뒤도 써도 되요.',
        '값은 $\\frac{비밀}{비밀}$ 이고 1 < 2 이면 되요.',
      ].join('\n\n'),
      ['코드 뒤의 글이면 되요.', '뒤도 되요.', '뒤도 써도 되요.', '이면 되요.']
    );
  });

  it('does not send what follows code that is never closed', () => {
    assertHidden('앞은 되요.\n\n{비밀.map((x) =>\n\n비밀', ['앞은 되요.']);
    assertHidden('앞은 되요.\n\nexport const a = {\n\n비밀: 1', ['앞은 되요.']);
    assertHidden('앞은 되요.\n\n<Box a="비밀\n\n비밀', ['앞은 되요.']);
    // In a sentence only the paragraph is lost.
    assertHidden('앞은 되요. {비밀\n비밀\n\n뒤는 되요.', ['앞은 되요.', '뒤는 되요.']);
  });

  it('handles CRLF', () => {
    assertHidden("import a from '비밀'\r\n\r\n앞은 되요.\r\n\r\n{/* 비밀\r\n비밀 */}\r\n\r\n뒤는 되요.\r\n", ['앞은 되요.', '뒤는 되요.']);
  });

  it('leaves all of this to Markdown as it is there', () => {
    const text = 'import 하고 {중괄호} 안의 글도 되요.';
    assert.deepStrictEqual(segmentMarkdown(text).hidden, []);
  });

  for (const pattern of ['{', '}', '<a ', '<a {', '<a "', '<a "x ', '{`', '{`${', "{'", "\\'", '{/*', '{//', '`', '{}', '<b>', 'a {\n\n', '<a {\n\n', 'export a\n', 'import x {\n\n', '`` ` {\n', '\n \t', '<a{<a{}}<']) {
    it(`reads 200,000 characters of ${JSON.stringify(pattern)} at once`, () => {
      const text = pattern.repeat(Math.ceil(200_000 / pattern.length));
      const started = Date.now();
      splitIntoUnits(text, segmentMarkdown(text, 'mdx'), 120);
      assert.ok(Date.now() - started < 1500, `${Date.now() - started}ms`);
    });
  }
});

describe('plain text', () => {
  const blocks = (text: string) => segmentMarkdown(text, 'text').blocks.map((b) => text.slice(b.start, b.end).trim());

  it('takes indented lines and lines between rules for prose', () => {
    assert.deepStrictEqual(blocks('제목\n\n    들여쓴 문단이면 되요.'), ['제목', '들여쓴 문단이면 되요.']);
    assert.deepStrictEqual(blocks('---\n공지입니다.\n---\n본문입니다.'), ['공지입니다.', '본문입니다.']);
  });

  it('still leaves out code blocks', () => {
    assert.deepStrictEqual(blocks('앞\n\n```\n비밀\n```\n\n뒤'), ['앞', '뒤']);
  });
});
