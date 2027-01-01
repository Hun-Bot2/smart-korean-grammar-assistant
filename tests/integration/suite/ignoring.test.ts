import * as assert from 'assert';
import * as vscode from 'vscode';
import { answering, check, fixAll, flagged, messagesDuring, openMarkdown, sentDuring, sleep, waitFor } from './helpers';

const run = (command: string, arg?: object) => vscode.commands.executeCommand(command, arg);

/** Put the cursor into the first place where `text` stands. */
function cursorIn(doc: vscode.TextDocument, text: string): vscode.Position {
  const at = doc.positionAt(doc.getText().indexOf(text) + 1);
  vscode.window.activeTextEditor!.selection = new vscode.Selection(at, at);
  return at;
}

const actionsAt = (doc: vscode.TextDocument, at: vscode.Position) =>
  vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', doc.uri, new vscode.Range(at, at));

const perform = (action: vscode.CodeAction) =>
  vscode.commands.executeCommand(action.command!.command, ...(action.command!.arguments ?? []));

describe('ignoring a sentence', () => {
  it('before a check keeps it on this computer, until it is edited', async () => {
    const quoted = '인용한 말이라서 이 문장은 그대로 두면 되요.';
    const other = '인용이 아니라서 이 문장은 꼭 고쳐야 되요.';
    const doc = await openMarkdown(`${quoted} ${other}`);
    cursorIn(doc, '그대로 두면');
    assert.deepStrictEqual(await sentDuring(() => run('bkga.ignoreSentenceAtCursor')), []);
    assert.deepStrictEqual(await sentDuring(check), [other]);
    assert.strictEqual(flagged(doc).length, 1);
    await fixAll();
    assert.strictEqual(doc.getText(), `${quoted} ${other.replace('되요', '돼요')}`);
    assert.deepStrictEqual(await sentDuring(check), []);

    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, new vscode.Position(0, 0), '새로 ');
    await vscode.workspace.applyEdit(edit);
    assert.deepStrictEqual(await sentDuring(check), [`새로 ${quoted}`]);
    assert.deepStrictEqual(flagged(doc), ['되요']);
  });

  it('hides its underlines at once, and a quick fix brings them back, all without sending', async () => {
    const doc = await openMarkdown('밑줄이 두 개면 되요 하고 적어도 되요. 그런데 옆 문장의 밑줄은 남아야 되요.');
    await check();
    assert.strictEqual(flagged(doc).length, 3);
    const sent = await sentDuring(async () => {
      const at = cursorIn(doc, '되요');
      const ignore = (await actionsAt(doc, at)).find((a) => a.title === '이 문장 무시하기');
      await perform(ignore!);
      assert.strictEqual(flagged(doc).length, 1);
      await check();
      assert.strictEqual(flagged(doc).length, 1);
      const restore = (await actionsAt(doc, at)).find((a) => a.title === '이 문장 무시 해제');
      await perform(restore!);
      assert.strictEqual(flagged(doc).length, 3);
    });
    assert.deepStrictEqual(sent, []);
  });

  it('works for a short one that would travel with its neighbour', async () => {
    const neighbour = '짧은 문장 옆에 있는 조금 더 긴 문장이면 되요.';
    const doc = await openMarkdown(`짧게 되요. ${neighbour}`);
    cursorIn(doc, '짧게');
    await run('bkga.ignoreSentenceAtCursor');
    assert.deepStrictEqual(await sentDuring(check), [neighbour]);

    const later = await openMarkdown('나중에 되요. 이미 같이 보낸 옆 문장은 다시 보내지 않아야 되요.');
    await check();
    cursorIn(later, '나중에');
    await run('bkga.ignoreSentenceAtCursor');
    assert.deepStrictEqual(await sentDuring(check), [], 'its neighbour was paid for already');
    assert.strictEqual(flagged(later).length, 1);
  });

  it('stays while the text around it is typed', async () => {
    const doc = await openMarkdown('뒤에 이어 써도 무시한 채로 있으면 되요.');
    await check();
    cursorIn(doc, '이어 써도');
    await run('bkga.ignoreSentenceAtCursor');
    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, new vscode.Position(0, 0), '# 제목\n\n');
    edit.insert(doc.uri, doc.positionAt(doc.getText().length), ' 다음 문장');
    await vscode.workspace.applyEdit(edit);
    await sleep(200);
    assert.deepStrictEqual(flagged(doc), []);
  });

  it('ends with an edit and is back after undoing it', async () => {
    const doc = await openMarkdown('고쳤다가 되돌린 문장도 무시한 채로 있으면 되요.');
    await check();
    cursorIn(doc, '되돌린');
    await run('bkga.ignoreSentenceAtCursor');
    await vscode.window.activeTextEditor!.edit((e) => e.insert(new vscode.Position(0, 5), ' 다시'));
    await waitFor(() => flagged(doc).length === 1 || undefined);
    await run('undo');
    await waitFor(() => flagged(doc).length === 0 || undefined);
  });

  it('lists those of the document and takes back the chosen ones', async () => {
    const doc = await openMarkdown('목록에 나올 첫째 문장이면 되요.\n\n목록에 나올 둘째 문장이면 되요.\n\n무시하지 않은 문장이면 되요.');
    await check();
    vscode.window.activeTextEditor!.selection = new vscode.Selection(0, 3, 2, 5);
    await run('bkga.ignoreSentenceAtCursor');
    assert.strictEqual(flagged(doc).length, 1);
    let listed: string[] = [];
    await answering(
      {
        pick: (items) => {
          listed = items.map((i) => `${i.description} ${i.label}`);
          return [items[1]];
        },
      },
      () => run('bkga.showIgnoredSentences')
    );
    assert.deepStrictEqual(listed, ['1행 목록에 나올 첫째 문장이면 되요.', '3행 목록에 나올 둘째 문장이면 되요.']);
    assert.strictEqual(flagged(doc).length, 2);
  });

  it('can take back all of them from a document without any', async () => {
    const doc = await openMarkdown('모두 해제하면 다시 보이는 문장이면 되요.');
    await check();
    cursorIn(doc, '모두');
    await run('bkga.ignoreSentenceAtCursor');
    assert.deepStrictEqual(flagged(doc), []);
    await openMarkdown('무시한 문장이 없는 문서');
    await messagesDuring(async () => {
      await run('bkga.showIgnoredSentences');
      await waitFor(() => flagged(doc).length === 1 || undefined);
    }, '모두 해제');
  });
});
