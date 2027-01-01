import * as assert from 'assert';
import * as vscode from 'vscode';
import {
  check,
  fixAll,
  flagged,
  messagesDuring,
  mockUrl,
  openMarkdown,
  piecesOf,
  requests,
  sentDuring,
  setGlobal,
  sleep,
  waitFor,
  withDictionary,
} from './helpers';

const sentences = (n: number, what: string) =>
  [...Array(n).keys()].map((i) => `${i}번째 ${what} 문장을 여기에 적으면 되요.`);

describe('what a check costs', () => {
  it('an edit costs the sentence it is in', async () => {
    const doc = await openMarkdown(sentences(20, '고칠').join(' '));
    await check();
    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, doc.positionAt(doc.getText().indexOf('7번째 고칠') + 4), '새로 ');
    await vscode.workspace.applyEdit(edit);
    assert.deepStrictEqual(await sentDuring(check), ['7번째 새로 고칠 문장을 여기에 적으면 되요.']);
  });

  it('fixing a selection costs the sentences in it', async () => {
    const said = sentences(20, '선택할');
    const doc = await openMarkdown(said.join('\n\n'));
    vscode.window.activeTextEditor!.selection = new vscode.Selection(6, 3, 8, 5); // the 3rd and the 4th
    const window = vscode.window as any;
    const { showQuickPick } = window;
    window.showQuickPick = async (items: unknown[]) => items;
    try {
      const sent = await sentDuring(() => messagesDuring(() => vscode.commands.executeCommand('bkga.fixSelection')));
      assert.deepStrictEqual(piecesOf(sent), [said[3], said[4]]);
    } finally {
      window.showQuickPick = showQuickPick;
    }
    assert.strictEqual(doc.lineAt(6).text, said[3].replace('되요', '돼요'));
    assert.strictEqual(doc.lineAt(8).text, said[4], 'only a part of it was selected, without the mistake');
    const others = said.filter((_, i) => i !== 3 && i !== 4);
    assert.deepStrictEqual(piecesOf(await sentDuring(check)), [...others].sort());
  });

  it('running the command again during a check sends nothing twice and loses nothing', async () => {
    const said = sentences(200, '느린');
    const doc = await openMarkdown(said.join(' '));
    const sent = await sentDuring(async () => {
      const first = check();
      await sleep(100);
      await Promise.all([first, check(), check()]);
    });
    assert.deepStrictEqual(piecesOf(sent), [...said].sort());
    assert.strictEqual(flagged(doc).length, said.length);
  });

  it('typing during a check costs the sentence that was changed', async () => {
    const doc = await openMarkdown(sentences(8, '편집 중인').join(' '));
    const before = (await requests()).length;
    const shown = await messagesDuring(async () => {
      await fetch(`${mockUrl}/__hold`); // or a busy computer gets to the edit after the answer
      const running = check();
      await waitFor(async () => (await requests()).length > before || undefined);
      const edit = new vscode.WorkspaceEdit();
      edit.insert(doc.uri, doc.positionAt(doc.getText().indexOf('3번째') + 4), '새로 ');
      await vscode.workspace.applyEdit(edit);
      await fetch(`${mockUrl}/__release`);
      await running;
    });
    assert.ok(shown.length === 1 && shown[0].includes('바뀐 문장 1개'), shown.join('\n'));
    assert.strictEqual(flagged(doc).length, 7, 'the others have their answers');
    assert.deepStrictEqual(await sentDuring(check), ['3번째 새로 편집 중인 문장을 여기에 적으면 되요.']);
  });

  it('a new word in the dictionary costs the sentences it is in', async () => {
    const said = [...sentences(20, '사전'), '이 문장에는 글다듬이가 들어 있습니다.'];
    await openMarkdown(said.join(' '));
    assert.deepStrictEqual(piecesOf(await sentDuring(check)), [...said].sort());
    await withDictionary(['글다듬이'], async () => {
      const synced = await sentDuring(() => vscode.commands.executeCommand('bkga.syncCustomDictionary'));
      assert.ok(synced.length === 1 && synced[0].includes('글다듬이'), synced.join('\n'));
      assert.deepStrictEqual(await sentDuring(check), ['이 문장에는 글다듬이가 들어 있습니다.']);
    });
    assert.deepStrictEqual(await sentDuring(check), [], 'without the dictionary the first answers still hold');
  });

  it('a verb of one syllable in the dictionary costs only the sentences it may be in', async () => {
    await withDictionary([], async () => {
      await openMarkdown([...sentences(20, '동사'), '양동이에 가득 담긴 찬물을 모두 퍼 왔습니다.'].join(' '));
      await check();
      await setGlobal('customDictionary.vvSet', ['푸다']);
      try {
        await vscode.commands.executeCommand('bkga.syncCustomDictionary');
        assert.deepStrictEqual(await sentDuring(check), ['양동이에 가득 담긴 찬물을 모두 퍼 왔습니다.']);
      } finally {
        await setGlobal('customDictionary.vvSet', undefined);
      }
    });
  });

  it('a fix across a Windows line end costs nothing afterwards', async () => {
    const doc = await openMarkdown('여기 끊긴\r\n낱말이 있으면 되요.\r\n\r\n그 아래 문단도 되요.');
    assert.strictEqual(doc.eol, vscode.EndOfLine.CRLF);
    await fixAll();
    assert.strictEqual(doc.getText(), '여기 끊긴\r\n말이 있으면 돼요.\r\n\r\n그 아래 문단도 돼요.');
    assert.deepStrictEqual(await sentDuring(check), []);
  });

  it('a spacing option costs the document once, and nothing when it is taken back', async () => {
    const said = sentences(5, '옵션');
    await openMarkdown(said.join(' '));
    const configs = async () => (await requests()).slice(-1)[0].body.config;
    assert.deepStrictEqual(piecesOf(await sentDuring(check)), [...said].sort());
    assert.strictEqual(await configs(), undefined, 'without an option the request is as before');
    try {
      await setGlobal('allowJoinedTerms', true);
      assert.deepStrictEqual(piecesOf(await sentDuring(check)), [...said].sort());
      assert.deepStrictEqual(await configs(), { disable_caret_spacing: true });
      await setGlobal('allowJoinedAuxiliaryVerbs', true);
      assert.deepStrictEqual(piecesOf(await sentDuring(check)), [...said].sort());
      assert.deepStrictEqual(await configs(), { disable_caret_spacing: true, disable_vx_spacing: true });
      assert.deepStrictEqual(await sentDuring(check), []);
    } finally {
      await setGlobal('allowJoinedAuxiliaryVerbs', undefined);
      await setGlobal('allowJoinedTerms', undefined);
    }
    assert.deepStrictEqual(await sentDuring(check), [], 'the first answers still hold');
  });

  it('more than 5,000 words are sent only after a yes', async () => {
    const said = sentences(900, '많은'); // 6 words each
    const doc = await openMarkdown(said.join(' '));
    let asked: string[] = [];
    const sentAfterNo = await sentDuring(async () => {
      asked = await messagesDuring(check);
    });
    assert.strictEqual(sentAfterNo.length, 0);
    assert.ok(asked.length === 1 && asked[0].includes('5,400어절'), asked.join('\n'));
    assert.deepStrictEqual(piecesOf(await sentDuring(() => messagesDuring(check, '보내기'))), [...said].sort());
    assert.strictEqual(flagged(doc).length, said.length);
  });
});
