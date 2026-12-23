import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { documentKind, LANGUAGES } from '../../src/core/documentKind';

describe('documentKind', () => {
  it('knows Markdown under every name VS Code has for it', () => {
    for (const [language, file] of [
      ['markdown', '/w/README.md'],
      ['skill', '/w/SKILL.md'],
      ['prompt', '/w/a.prompt.md'],
      ['instructions', '/w/a.instructions.md'],
      ['chatagent', '/w/a.agent.md'],
    ]) {
      assert.strictEqual(documentKind(language, file), 'markdown', language);
    }
    assert.strictEqual(documentKind('markdown', undefined), 'markdown');
  });

  it('reads .mdx as MDX whatever language it is set to', () => {
    for (const language of ['mdx', 'markdown', 'plaintext']) {
      assert.strictEqual(documentKind(language, '/w/글.MDX'), 'mdx', language);
    }
    assert.strictEqual(documentKind('mdx', undefined), 'mdx');
  });

  it('takes plain text only from .txt and new documents', () => {
    assert.strictEqual(documentKind('plaintext', '/w/메모.txt'), 'text');
    assert.strictEqual(documentKind('plaintext', undefined), 'text');
    for (const file of ['/w/server.key', '/w/dump.log', '/w/.env', '/w/LICENSE', '/w.txt/id_rsa']) {
      assert.strictEqual(documentKind('plaintext', file), undefined, file);
    }
    assert.strictEqual(documentKind('javascript', '/w/a.js'), undefined);
  });

  it('package.json offers the shortcuts and commands for the same languages', () => {
    const text = fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8');
    const { activationEvents } = JSON.parse(text);
    const clauses = [...text.matchAll(/editorLangId (=~|==) ([^"&]+)/g)].map((m) => m[2].trim());
    assert.ok(clauses.length > 5);
    assert.deepStrictEqual([...new Set(clauses)], [`/^(${LANGUAGES.join('|')})$/`]);
    // Not for every plain text file: there a command starts BKGA.
    assert.deepStrictEqual(
      activationEvents,
      LANGUAGES.filter((l) => l !== 'plaintext').map((l) => `onLanguage:${l}`)
    );
  });
});
