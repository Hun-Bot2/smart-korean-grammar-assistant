import * as assert from 'assert';
import * as vscode from 'vscode';
import { answering, check, fixAll, flagged, messagesDuring, mockUrl, openMarkdown, requests, setGlobal, waitFor } from './helpers';

const all = (items: any[]) => items;
const run = (command: string) => messagesDuring(() => answering({ pick: all }, () => vscode.commands.executeCommand(command)));

describe('fixing and turning off', () => {
  it('a word selected in part is fixed, one next to the selection is not', async () => {
    const doc = await openMarkdown('반만 골라도 고치면 되요 그리고 옆은 두면 되요.');
    const at = doc.getText().indexOf('되요');
    const next = doc.getText().lastIndexOf('되요');
    vscode.window.activeTextEditor!.selection = new vscode.Selection(0, at + 1, 0, next);
    await run('bkga.fixSelection');
    assert.strictEqual(doc.getText(), '반만 골라도 고치면 돼요 그리고 옆은 두면 되요.');
  });

  it('목록으로 검토 후 고치기 is for the whole document, whatever is selected', async () => {
    const doc = await openMarkdown('첫째 줄을 골라 두어도 되요.\n\n둘째 줄까지 모두 보면 되요.');
    vscode.window.activeTextEditor!.selection = new vscode.Selection(0, 0, 0, 3);
    await run('bkga.fixDocument');
    assert.strictEqual(doc.getText(), '첫째 줄을 골라 두어도 돼요.\n\n둘째 줄까지 모두 보면 돼요.');
  });

  it('a suggestion to delete says so', async () => {
    const doc = await openMarkdown('여기에 군말군말 적혀 있는 말은 지웁니다.');
    await check();
    assert.deepStrictEqual(flagged(doc), ['군말군말']);
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
      'vscode.executeHoverProvider',
      doc.uri,
      new vscode.Position(0, 5)
    );
    const text = hovers.flatMap((h) => h.contents).map((c) => (c as vscode.MarkdownString).value).join('\n');
    assert.ok(text.includes('**(삭제)**') && !text.includes('****'), text);
  });

  it('되돌리기 works after another tab was opened', async () => {
    const said = '다른 탭을 열어도 되돌리면 되요.';
    const doc = await openMarkdown(said);
    const window = vscode.window as any;
    const { showInformationMessage } = window;
    let press = (_: string) => {};
    window.showInformationMessage = () => new Promise((resolve) => (press = resolve));
    try {
      await fixAll();
    } finally {
      window.showInformationMessage = showInformationMessage;
    }
    assert.ok(doc.getText().includes('돼요'), doc.getText());
    await openMarkdown('앞에 있는 다른 문서');
    press('되돌리기');
    await waitFor(() => doc.getText() === said || undefined);
  });

  it('turning BKGA off during a check stops it and shows nothing', async () => {
    const doc = await openMarkdown('검사하는 동안에 끄면 표시하지 않아야 되요.');
    const before = (await requests()).length;
    try {
      await messagesDuring(async () => {
        await fetch(`${mockUrl}/__hold`);
        const running = check();
        await waitFor(async () => (await requests()).length > before || undefined);
        await setGlobal('enabled', false);
        await fetch(`${mockUrl}/__release`);
        await running;
      });
      assert.deepStrictEqual(flagged(doc), []);
    } finally {
      await setGlobal('enabled', undefined);
    }
  });
});
