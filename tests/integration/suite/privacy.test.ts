import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  answering,
  bkgaDiagnostics,
  check,
  fixAll,
  flagged,
  messagesDuring,
  openMarkdown,
  readLog,
  requests,
  resultFiles,
  sentDuring,
  setGlobal,
  sleep,
  userSettings,
  waitFor,
  withDictionary,
  workspace,
} from './helpers';

const settings = () => vscode.workspace.getConfiguration('bkga');

describe('what leaves the editor', () => {
  it('masks code, addresses, personal data and keys, and still places the issue right', async () => {
    const doc = await openMarkdown(
      [
        '`secretCode()` 를 쓰면 되요. [문서](https://wiki.example.com/page?token=url-token-1) 참고.',
        '',
        '문의는 hong@example.com 또는 010-1234-5678로 하면 되요.',
        '',
        '배포 키는 ghp_16C7e42F292c6912E7710c838347Ae178B4a 이고 비밀번호: hunter2! 라고 쓰면 되요.',
        '',
        '1. 설치',
        '    ```bash',
        '    export LIST_SECRET=in-a-list',
        '    ```',
        '',
        '> ```',
        '> quoted-secret',
        '> ```',
        '> 인용문도 고치면 되요.',
      ].join('\n')
    );
    const sent = (await sentDuring(check)).join('\n');
    for (const secret of [
      'secretCode',
      'wiki.example.com',
      'url-token-1',
      'hong',
      '1234',
      'ghp_',
      'hunter2',
      'LIST_SECRET',
      'quoted-secret',
    ]) {
      assert.ok(!sent.includes(secret), `${secret} was sent:\n${sent}`);
    }
    assert.ok(sent.includes('`xxxxxxXxxx()`') || sent.includes('`xxxxxxxxxx()`'), sent);
    assert.deepStrictEqual(flagged(doc), ['되요', '되요', '되요', '되요']);
  });

  it('does not send text without any Hangul', async () => {
    await openMarkdown('This paragraph is in English only.\n\n이 문단은 한국어다.');
    assert.deepStrictEqual(await sentDuring(check), ['이 문단은 한국어다.']);
  });

  it('reads Hangul in pieces (NFD) like any other: composed, masked, and placed right', async () => {
    const said = '맥에서 붙여 넣으면 되요. 비밀번호: nfd-pass77 입니다. 🚀 그래도 되요.';
    const doc = await openMarkdown(said.normalize('NFD'));
    const sent = (await sentDuring(check)).join('\n');
    assert.ok(sent.includes('맥에서 붙여 넣으면 되요.'), sent);
    assert.ok(!sent.includes('nfd-pass77'), sent);
    assert.deepStrictEqual(flagged(doc), ['되요', '되요'].map((word) => word.normalize('NFD')));
    await fixAll();
    assert.strictEqual(doc.getText().normalize('NFC'), said.replace(/되요/g, '돼요'));
    assert.deepStrictEqual(await sentDuring(check), [], 'what was fixed was sent again');
  });

  it('sends the same sentence once even if it is there twice', async () => {
    const doc = await openMarkdown('같은 문단이 두 번 있어도 되요.\n\n---\n\n같은 문단이 두 번 있어도 되요.');
    assert.strictEqual((await sentDuring(check)).join('').match(/같은 문단/g)?.length, 1);
    assert.deepStrictEqual(flagged(doc), ['되요', '되요']);
  });

  it('leaves English words alone that also read as Korean keys', async () => {
    const said = '바른AI와 SNS, DB를 쓰고 git으로 fork 한 뒤 todo를 정리하는 work 문서';
    const doc = await openMarkdown(said);
    await fixAll();
    assert.strictEqual(doc.getText(), said);
  });

  it('names the app in every request, in a form Bareun counts', async () => {
    const before = (await requests()).length;
    await openMarkdown('앱을 알리는지 확인하는 문장이면 되요.');
    await check();
    await withDictionary(['글다듬이'], () => vscode.commands.executeCommand('bkga.syncCustomDictionary'));
    const sent = (await requests()).slice(before);
    assert.deepStrictEqual(
      sent.map((r) => r.path.split('/').pop()),
      ['CorrectError', 'UpdateCustomDictionary']
    );
    sent.forEach((r) => assert.match(r.appId, /^app-[\w.~-]{1,60}$/));
  });
});

describe('what stays on the computer', () => {
  it('turning off bkga.rememberResults deletes the saved results', async () => {
    await openMarkdown('저장될 문단이다.');
    await check();
    await waitFor(() => (resultFiles().length === 1 ? true : undefined));
    await setGlobal('rememberResults', false);
    await waitFor(() => (resultFiles().length === 0 ? true : undefined));
    await openMarkdown('저장되지 않을 문단이다.');
    await check();
    await sleep(2600);
    assert.deepStrictEqual(resultFiles(), []);
    await setGlobal('rememberResults', undefined);
    await waitFor(() => (resultFiles().length === 1 ? true : undefined));
  });

  it('저장된 검사 결과 지우기 forgets everything', async () => {
    await vscode.commands.executeCommand('bkga.clearResults');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(resultFiles()[0], 'utf8')).entries, []);
    await openMarkdown('저장될 문단이다.');
    assert.strictEqual((await sentDuring(check)).length, 1, 'must be asked again');
  });

  it('writes ignored words to the user settings, not into the project', async () => {
    await vscode.commands.executeCommand('bkga.ignoreWord', { word: '김아무개' });
    await waitFor(() => (settings().inspect('ignoreWords')?.globalValue ? true : undefined));
    assert.ok(!fs.readFileSync(path.join(workspace, '.vscode', 'settings.json'), 'utf8').includes('김아무개'));
    await setGlobal('ignoreWords', undefined);
  });
});

describe('the API key', () => {
  it('a malformed key in the settings is neither used nor echoed', async () => {
    const shown = await messagesDuring(async () => {
      await setGlobal('bareun.apiKey', 'broken key 0003');
      await sleep(500);
    });
    assert.strictEqual(shown.length, 1);
    assert.ok(shown[0].includes('형식') && !shown[0].includes('0003'), shown[0]);
    await setGlobal('bareun.apiKey', undefined);
    await openMarkdown('키를 확인하는 문단이다.');
    await check();
    assert.strictEqual((await requests()).pop().apiKey, 'it-test-key-0002');
  });

  it('a new key takes the place of a malformed one in the settings', async () => {
    await messagesDuring(async () => {
      await setGlobal('bareun.apiKey', 'broken key 0004');
      await sleep(500);
      await answering({ input: 'it-test-key-0002' }, () => vscode.commands.executeCommand('bkga.setApiKey'));
    });
    assert.strictEqual(settings().inspect('bareun.apiKey')?.globalValue, undefined);
  });

  it('a key in the project settings is reported and never used', async () => {
    await waitFor(() => (readLog().includes('프로젝트 설정 파일에 API 키가 있습니다') ? true : undefined));
    assert.ok((await requests()).every((r) => r.apiKey !== 'workspace-key-0009'));
  });

  it('the user settings hold no key at the end', () => {
    assert.ok(!/key-000\d/.test(fs.readFileSync(userSettings, 'utf8')));
  });
});

describe('the log', () => {
  it('has no document text, key, path or custom server name in it', async () => {
    await openMarkdown('로그비밀 문단은 되요.');
    await check();
    assert.strictEqual(bkgaDiagnostics(vscode.window.activeTextEditor!.document.uri).length, 1);
    await vscode.commands.executeCommand('bkga.debugStatus');
    const log = await waitFor(() => (readLog().includes('마지막 검사:') ? readLog() : undefined));
    assert.ok(log.includes('검사했습니다. 전체 1문장 · 새 문장 1 · 답 없음 0 · 사용 3어절 · 요청 1건'), log);
    for (const secret of ['로그비밀', '되요', '돼요', 'key-000', '127.0.0.1', os.homedir(), workspace]) {
      assert.ok(!log.includes(secret), `${secret} is in the log:\n${log}`);
    }
  });
});
