import * as assert from 'assert';
import { openIssues, parseResultsFile, resultId, sealIssues } from '../../src/core/sealedResults';

const scope = 'https://api.bareun.ai/x\u0000\u0000';
const text = '오늘 저녁에 만나면 되요.';
const issues = [{ start: 11, end: 13, original: '되요', suggestions: ['돼요'], category: 'GRAMMER' }];

describe('sealed results', () => {
  it('opens only with the text it is about', () => {
    const sealed = sealIssues(scope, text, issues);
    assert.deepStrictEqual(openIssues(scope, text, sealed), issues);
    assert.strictEqual(openIssues(scope, text + ' ', sealed), undefined);
    assert.strictEqual(openIssues('other', text, sealed), undefined);
  });

  it('shows nothing of the document, not even encoded', () => {
    const sealed = sealIssues(scope, text, issues);
    const raw = Buffer.from(sealed, 'base64').toString('utf8') + sealed + resultId(scope, text);
    assert.ok(!/되요|돼요|GRAMMER|suggestions/.test(raw));
    assert.notStrictEqual(sealed, sealIssues(scope, text, issues), 'the same answer must not look the same');
  });

  it('keeps "nothing to correct" in as little room as possible', () => {
    assert.strictEqual(sealIssues(scope, text, []), '');
    assert.deepStrictEqual(openIssues(scope, text, ''), []);
  });

  it('treats a damaged entry or file as unknown', () => {
    const sealed = sealIssues(scope, text, issues);
    assert.strictEqual(openIssues(scope, text, sealed.slice(0, -8)), undefined);
    assert.deepStrictEqual(parseResultsFile('{"entries":'), { clearedAt: 0, entries: [] });
    assert.deepStrictEqual(parseResultsFile('{"clearedAt":"x","entries":[1,["ab","c"],null]}'), { clearedAt: 0, entries: [] });
    const id = resultId(scope, text);
    assert.deepStrictEqual(parseResultsFile(JSON.stringify({ clearedAt: 5, entries: [[id, sealed]] })), {
      clearedAt: 5,
      entries: [[id, sealed]],
    });
  });
});
