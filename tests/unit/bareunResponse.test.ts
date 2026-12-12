import * as assert from 'assert';
import { parseCorrectErrorResponse } from '../../src/core/bareunResponse';

describe('parseCorrectErrorResponse', () => {
  const text = '🔴 오늘은 안되요';

  const response = {
    revisedBlocks: [
      {
        origin: { content: '안되요', beginOffset: 6, length: 3 },
        revised: '안 돼요',
        revisions: [
          { revised: '안 돼요', category: 'SPACING', helpId: 'h1', score: 0.9 },
          { revised: '안돼요', category: 'GRAMMER', helpId: 'h2' },
        ],
        lemma: '',
        pos: 'POS_UNK',
      },
      { origin: { content: '오늘은', beginOffset: 2, length: 3 }, revised: '오늘은', revisions: [] },
    ],
    helps: { h1: { id: 'h1', category: 'SPACING', comment: '부정 부사 안은 띄어 씁니다.', ruleArticle: '한글 맞춤법 제2항' } },
  };

  it('maps UTF-32 offsets after an emoji to the right UTF-16 span', () => {
    const [issue] = parseCorrectErrorResponse(response, text);
    assert.strictEqual(issue.original, '안되요');
    assert.strictEqual(text.slice(issue.start, issue.end), '안되요');
  });

  it('collects candidates, category and help', () => {
    const [issue] = parseCorrectErrorResponse(response, text);
    assert.deepStrictEqual(issue.suggestions, ['안 돼요', '안돼요']);
    assert.strictEqual(issue.category, 'SPACING');
    assert.strictEqual(issue.help?.comment, '부정 부사 안은 띄어 씁니다.');
    assert.strictEqual(issue.pos, undefined);
  });

  it('skips blocks without revisions', () => {
    assert.strictEqual(parseCorrectErrorResponse(response, text).length, 1);
  });

  it('drops a block whose claimed content does not match (never misplaces an edit)', () => {
    const bad = { revisedBlocks: [{ ...response.revisedBlocks[0], origin: { content: '안되요', beginOffset: 2, length: 3 } }] };
    assert.deepStrictEqual(parseCorrectErrorResponse(bad, text), []);
  });

  it('tolerates hostile or malformed input', () => {
    assert.deepStrictEqual(parseCorrectErrorResponse(null, text), []);
    assert.deepStrictEqual(parseCorrectErrorResponse({ revisedBlocks: 'x' }, text), []);
    assert.deepStrictEqual(
      parseCorrectErrorResponse({ revisedBlocks: [{ origin: { beginOffset: 1e9, length: 5 }, revised: 'x', revisions: [{}] }] }, text),
      []
    );
    assert.deepStrictEqual(
      parseCorrectErrorResponse({ revisedBlocks: [{ origin: { beginOffset: 0, length: 1 }, revised: { evil: true }, revisions: [{ revised: 42 }] }] }, text),
      []
    );
  });

  it('accepts snake_case and string int64 offsets', () => {
    const r = {
      revised_blocks: [
        { origin: { begin_offset: '2', length: '3' }, revised: '오늘', revisions: [{ revised: '오늘', category: 9, help_id: 'x' }] },
      ],
    };
    const [issue] = parseCorrectErrorResponse(r, text);
    assert.strictEqual(issue.original, '오늘은');
    assert.strictEqual(issue.category, 'TYPO');
  });
});
