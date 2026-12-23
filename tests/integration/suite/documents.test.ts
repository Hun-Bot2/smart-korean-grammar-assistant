import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { check, fixAll, flagged, messagesDuring, sentDuring, setGlobal, workspace } from './helpers';

async function openFile(name: string, content: string): Promise<vscode.TextDocument> {
  const file = path.join(workspace, name);
  fs.writeFileSync(file, content);
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
  await vscode.window.showTextDocument(doc);
  return doc;
}

describe('the documents it checks', () => {
  it('fixes the prose of an MDX file and nothing else', async () => {
    const mdx = (word: string) =>
      [
        "import { Tabs } from './비밀되요'",
        '',
        "export const meta = { title: '비밀 제목이면 되요' }",
        '',
        `MDX 문서도 이렇게 고치면 ${word}.`,
        '',
        '<Callout title="비밀 속성이면 되요">',
        `    들여쓴 알림 안의 글도 ${word}.`,
        '</Callout>',
        '',
        "{list.map((x) => <li key={x}>비밀 되요</li>)}",
      ].join('\n');
    const doc = await openFile('글.mdx', mdx('되요'));
    const sent = (await sentDuring(check)).join('\n');
    assert.ok(sent.includes('들여쓴 알림') && !/비밀|import|export|Callout|list/.test(sent), sent);
    assert.deepStrictEqual(flagged(doc), ['되요', '되요']);
    await fixAll();
    assert.strictEqual(doc.getText(), mdx('돼요'));
    await doc.save();
  });

  it('checks Markdown that VS Code calls something else, text files and new documents', async () => {
    for (const name of ['SKILL.md', 'a.prompt.md', 'b.instructions.md', 'c.agent.md', '메모.txt']) {
      const doc = await openFile(name, `    ${name} 파일도 검사하면 되요.`.slice(name.endsWith('.txt') ? 0 : 4));
      assert.deepStrictEqual(await messagesDuring(check), [], name);
      assert.deepStrictEqual(flagged(doc), ['되요'], `${name} (${doc.languageId})`);
    }
    const fresh = await vscode.workspace.openTextDocument({ language: 'plaintext', content: '저장하지 않은 문서도 되요.' });
    await vscode.window.showTextDocument(fresh);
    await check();
    assert.deepStrictEqual(flagged(fresh), ['되요']);
  });

  it('says which files it checks instead of sending any other', async () => {
    for (const name of ['server.log.1', 'keys.pem', 'a.js']) {
      await openFile(name, '이 파일은 보내면 안 되요.');
      let shown: string[] = [];
      assert.deepStrictEqual(await sentDuring(async () => (shown = await messagesDuring(fixAll))), [], name);
      assert.ok(shown.length === 1 && shown[0].includes('MDX(.mdx)'), `${name}: ${shown.join('\n')}`);
    }
  });

  it('keeps to bkga.includePaths for every kind', async () => {
    await setGlobal('includePaths', ['**/*.md']);
    try {
      await openFile('밖.mdx', '정한 파일이 아니면 보내지 않으면 되요.');
      let shown: string[] = [];
      assert.deepStrictEqual(await sentDuring(async () => (shown = await messagesDuring(check))), []);
      assert.ok(shown[0]?.includes('검사 대상'), shown.join('\n'));
    } finally {
      await setGlobal('includePaths', undefined);
    }
  });
});
