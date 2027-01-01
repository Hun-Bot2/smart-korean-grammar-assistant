import * as assert from 'assert';
import { parseCorrectErrorResponse, parseReadTo, parseUsage } from '../../src/core/bareunResponse';

describe('parseReadTo', () => {
  const text = '🔴 오늘은 안되요';

  it('is the whole text unless Bareun says otherwise', () => {
    for (const json of [{}, null, { truncation: null }, { truncation: 'x' }]) {
      assert.strictEqual(parseReadTo(json, text), text.length);
    }
  });

  it('is where Bareun stopped, in UTF-16', () => {
    assert.strictEqual(text.slice(0, parseReadTo({ truncation: { droppedBeginOffset: 5, processedChars: 5 } }, text)), '🔴 오늘은');
    assert.strictEqual(parseReadTo({ truncation: { dropped_begin_offset: '5' } }, text), 6);
    assert.strictEqual(parseReadTo({ truncation: { processed_chars: 5 } }, text), 6);
  });

  it('is nothing if the numbers are missing or make no sense', () => {
    for (const truncation of [{}, { droppedBeginOffset: -3 }, { droppedBeginOffset: 'x' }, { processedChars: NaN }]) {
      assert.strictEqual(parseReadTo({ truncation }, text), 0);
    }
    assert.strictEqual(parseReadTo({ truncation: { droppedBeginOffset: 1e9 } }, text), text.length);
  });
});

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

  it('drops a block that does not say how long the mistake is', () => {
    const block = (origin: object) => ({ revisedBlocks: [{ origin, revisions: [{ revised: '돼요', category: 'GRAMMER' }] }] });
    for (const origin of [{ beginOffset: 2 }, { beginOffset: 2, length: 0 }, { beginOffset: 2, length: -1 }]) {
      assert.deepStrictEqual(parseCorrectErrorResponse(block(origin), '가 되요.'), []);
    }
    assert.strictEqual(parseCorrectErrorResponse(block({ beginOffset: 2, length: 2 }), '가 되요.').length, 1);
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

  it('writes line ends as the text has them, or the fixed text is not the one it expects', () => {
    const answer = (revised: string) => ({
      revisedBlocks: [{ origin: { beginOffset: 2, length: 6 }, revised, revisions: [{ revised, category: 'GRAMMER' }] }],
    });
    const windows = '앞 줄은\r\n되요.';
    assert.deepStrictEqual(parseCorrectErrorResponse(answer('줄은\n돼요'), windows)[0].suggestions, ['줄은\r\n돼요']);
    assert.deepStrictEqual(parseCorrectErrorResponse(answer('줄은\r\n돼요'), windows)[0].suggestions, ['줄은\r\n돼요']);
    assert.deepStrictEqual(parseCorrectErrorResponse(answer('줄은\n되요'), windows), [], 'nothing else is different');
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

describe('parseUsage', () => {
  const answer = (quota: object, limits: object = { max_text_length: 5000, rate_limit_per_sec: 1 }) => ({
    plan: { name: 'Free' },
    quota: { limit: 20_000, extra: 0, used: 7_000, remaining: 13_000, overage: 0, onetime_balance: 0, ...quota },
    limits,
  });

  it('reads what is left of the plan', () => {
    assert.deepStrictEqual(parseUsage(answer({})), { wordsLeft: 13_000, requestsPerSecond: 1 });
    assert.deepStrictEqual(parseUsage(answer({ onetime_balance: 5_000 })), { wordsLeft: 18_000, requestsPerSecond: 1 });
    assert.strictEqual(parseUsage(answer({ remaining: -30 }))?.wordsLeft, 0);
  });

  it('takes null for a plan without a limit', () => {
    assert.strictEqual(parseUsage(answer({ limit: null, remaining: null }))?.wordsLeft, Infinity);
  });

  it('makes nothing up', () => {
    for (const json of [undefined, null, 'x', [], {}, { quota: 3 }, answer({ remaining: 'many' }), answer({ remaining: null })]) {
      assert.strictEqual(parseUsage(json), undefined, JSON.stringify(json));
    }
    assert.strictEqual(parseUsage(answer({}, { rate_limit_per_sec: 0 }))?.requestsPerSecond, undefined);
    assert.strictEqual(parseUsage({ quota: answer({}).quota })?.requestsPerSecond, undefined);
  });
});
