import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

/** The rules of AGENTS.md that a machine can check. */

const root = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));

function filesIn(dir: string): string[] {
  return fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? filesIn(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
}
const sources = filesIn('src').filter((f) => f.endsWith('.ts'));
/** A source file without its comments. */
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');

describe('architecture', () => {
  it('src/core runs without VS Code', () => {
    for (const file of sources.filter((f) => f.startsWith('src/core/'))) {
      for (const [, from] of code(file).matchAll(/from '([^']+)'/g)) {
        assert.ok(from.startsWith('./') || ['crypto', '../constants'].includes(from), `${file} imports ${from}`);
      }
    }
  });

  it('only src/bareun/client.ts talks to the network', () => {
    for (const file of sources.filter((f) => f !== 'src/bareun/client.ts')) {
      assert.ok(!/\bfetch\(|from '(?:node:)?(?:https?|net|tls|http2|dgram|undici)'/.test(code(file)), file);
    }
  });

  it('nothing is logged but codes and counts', () => {
    for (const file of sources) {
      assert.ok(!/\bconsole\./.test(code(file)), `${file}: use log from logger.ts`);
      for (const [call] of code(file).matchAll(/\blog\.(?:debug|info|warn|error)\([^;]*;/g)) {
        assert.ok(!/\.message\b|\bapiKey\b(?!\()|\btext\b(?!\.length)|JSON\.stringify/.test(call), `${file}: ${call}`);
      }
    }
  });

  it('there are no runtime dependencies', () => {
    assert.strictEqual(pkg.dependencies, undefined);
  });
});

describe('package.json', () => {
  const settings = pkg.contributes.configuration.properties;

  it('declares exactly the commands that are registered', () => {
    const declared = pkg.contributes.commands.map((c: { command: string }) => c.command).sort();
    const registered = [...read('src/commands.ts').matchAll(/^ {4}'(bkga\.\w+)':/gm)].map((m) => m[1]).sort();
    assert.deepStrictEqual(registered, declared);
  });

  it('declares every setting the code reads', () => {
    for (const [, key] of read('src/config.ts').matchAll(/c\.get(?:<[^>]+>)?\('([\w.]+)'/g)) {
      assert.ok(settings[`bkga.${key}`], key);
    }
  });

  it('lets no project decide where the key and the text go', () => {
    for (const key of ['bkga.bareun.endpoint', 'bkga.bareun.apiKey', 'bkga.customDictionary.endpoint']) {
      assert.strictEqual(settings[key].scope, 'application', key);
    }
    assert.strictEqual(settings['bkga.bareun.apiKey'].ignoreSync, true);
  });
});

describe('documents', () => {
  const documents = [
    ...['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'README.md'],
    ...['docs', 'media', '.github', '.claude/skills'].flatMap(filesIn).filter((f) => /\.(?:md|yml)$/.test(f)),
  ];

  it('name only files that exist', () => {
    for (const doc of documents) {
      const text = read(doc);
      const links = [...text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)].map((m) => path.join(path.dirname(doc), m[1]));
      const paths = [...text.matchAll(/`((?:src|tests|docs|scripts|media|\.github|\.claude)\/[\w./-]+)`/g)].map((m) => m[1]);
      for (const file of [...links, ...paths].filter((f) => !f.includes('.local.'))) {
        assert.ok(fs.existsSync(path.join(root, file)), `${doc} names ${file}`);
      }
    }
  });

  it('name only npm scripts that exist', () => {
    for (const doc of documents) {
      for (const [, script] of read(doc).matchAll(/npm run ([\w:-]+)/g)) {
        assert.ok(pkg.scripts[script], `${doc} names npm run ${script}`);
      }
    }
  });

  it('name only commands the palette offers', () => {
    const { commands, menus } = pkg.contributes;
    const hidden = menus.commandPalette.filter((m: { when: string }) => m.when === 'false');
    const offered = commands.filter((c: object) => !hidden.some((h: object) => (h as any).command === (c as any).command));
    const names = new Set(offered.map((c: { title: string }) => `BKGA: ${c.title}`));
    const mentions = [
      ...[...documents, 'package.json'].map((f) => [f, /(?:\*\*|`|")(BKGA: [^*`"\\]+)(?:\*\*|`|\\?")/g] as const),
      ...sources.map((f) => [f, /(?:<code>|")(BKGA: [^<"]+)(?:<\/code>|")/g] as const),
    ];
    for (const [file, mention] of mentions) {
      for (const [, name] of read(file).matchAll(mention)) {
        assert.ok(names.has(name), `${file} names ${name}`);
      }
    }
  });

  it('hold no path from somebody’s home folder', () => {
    for (const doc of documents) {
      assert.ok(!/\/(?:Users|home)\/\w+\//.test(read(doc)), doc);
    }
  });
});
