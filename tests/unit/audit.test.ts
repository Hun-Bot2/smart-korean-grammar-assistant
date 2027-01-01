import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

const { ACCEPTED, judge } = require('../../scripts/audit.js');

const root = path.resolve(__dirname, '../..');
const advisory = (id: string, severity: string, name = 'parser') => ({
  name,
  severity,
  title: 'Something bad',
  url: `https://github.com/advisories/${id}`,
});
const report = (...via: unknown[]) => ({ vulnerabilities: { parser: { via } } });
const lock = (...users: string[]) => ({
  packages: {
    '': { devDependencies: { mocha: '1' } },
    'node_modules/parser': {},
    ...Object.fromEntries(users.map((u) => [`node_modules/${u}`, { dependencies: { parser: '1' } }])),
  },
});
const accepted = [{ id: 'GHSA-known', usedBy: ['mocha'], reason: 'never loaded' }];
const ids = (list: { id: string }[]) => list.map((a) => a.id);

describe('audit', () => {
  it('stops at a serious advisory nobody has looked at', () => {
    for (const severity of ['high', 'critical', 'a word npm adds one day']) {
      const { serious } = judge(report(advisory('GHSA-new', severity)), lock('mocha'), accepted);
      assert.deepStrictEqual(ids(serious), ['GHSA-new'], severity);
      assert.deepStrictEqual(serious[0].usedBy, ['mocha']);
    }
  });

  it('lets an accepted one pass, but no other of the same package', () => {
    const both = report(advisory('GHSA-known', 'high'), advisory('GHSA-new', 'high'));
    const result = judge(both, lock('mocha'), accepted);
    assert.deepStrictEqual(ids(result.accepted), ['GHSA-known']);
    assert.deepStrictEqual(ids(result.serious), ['GHSA-new']);
  });

  it('asks again when another package starts to use the accepted one', () => {
    const known = report(advisory('GHSA-known', 'high'));
    for (const other of ['@vscode/vsce', '@vscode/vsce/node_modules/glob']) {
      assert.deepStrictEqual(ids(judge(known, lock('mocha', other), accepted).serious), ['GHSA-known'], other);
    }
    const direct = { packages: { '': { devDependencies: { parser: '1' } } } };
    assert.deepStrictEqual(judge(known, direct, accepted).serious[0].usedBy, ['package.json']);
  });

  it('does not take one as accepted when nothing in the lockfile explains where it comes from', () => {
    const unknown = judge(report(advisory('GHSA-known', 'high')), { packages: { '': {} } }, accepted);
    assert.deepStrictEqual(ids(unknown.serious), ['GHSA-known']);
  });

  it('only counts the minor ones, and every advisory once', () => {
    const result = judge(report('another-package', advisory('GHSA-a', 'low'), advisory('GHSA-b', 'moderate')), lock('mocha'));
    assert.deepStrictEqual(ids(result.minor), ['GHSA-a', 'GHSA-b']);
    assert.deepStrictEqual([...result.serious, ...result.accepted], []);
  });

  it('does not take a failed audit for a clean one', () => {
    assert.throws(() => judge({ message: 'ECONNREFUSED', error: {} }, lock()), /ECONNREFUSED/);
    assert.throws(() => judge({}, lock()));
  });

  it('accepts mocha’s serializer only while tests do not run in parallel', () => {
    assert.deepStrictEqual(ids(ACCEPTED), ['GHSA-5c6j-r48x-rmvq']);
    for (const file of ['.mocharc.json', 'package.json', 'tests/integration/suite/index.ts']) {
      assert.ok(!/\bparallel\b/.test(fs.readFileSync(path.join(root, file), 'utf8')), file);
    }
  });
});
