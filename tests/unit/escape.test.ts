import * as assert from 'assert';
import { escapeHtml, escapeMarkdown, inlineCode } from '../../src/core/escape';

describe('escape', () => {
  it('neutralises markdown command links', () => {
    const evil = '[click](command:workbench.action.terminal.sendSequence?%5B%5D)';
    const out = escapeMarkdown(evil);
    assert.ok(!/\[click\]\(/.test(out));
    assert.ok(out.includes('\\['));
  });

  it('builds code spans that cannot be closed early', () => {
    const span = inlineCode('a `b` c');
    assert.ok(span.startsWith('`` '));
    assert.ok(span.endsWith(' ``'));
    assert.strictEqual(inlineCode(''), '`␣`');
  });

  it('escapes html', () => {
    assert.strictEqual(escapeHtml('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
  });
});
