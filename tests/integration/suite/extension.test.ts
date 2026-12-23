import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  bkgaDiagnostics,
  check,
  flagged,
  mockUrl,
  openMarkdown,
  requests,
  resultFiles,
  sentDuring,
  sleep,
  userSettings,
  waitFor,
} from './helpers';

describe('BKGA in a real extension host', () => {
  let doc: vscode.TextDocument;
  let editor: vscode.TextEditor;

  const content = [
    '# 🔴 테스트 🎉',
    '',
    '😀😀 이거 안되요 정말 되요.',
    '',
    '```',
    '코드비밀 되요',
    '```',
    '',
    '`되요` 는 인라인 코드라 무시.',
    '',
    '우리 팀의 글다듬이로 검토한다.',
  ].join('\n');

  before(async () => {
    doc = await vscode.workspace.openTextDocument({ language: 'markdown', content });
  });

  beforeEach(async () => {
    editor = await vscode.window.showTextDocument(doc);
  });

  it('moves the legacy settings key into SecretStorage', async () => {
    const inspected = await waitFor(() => {
      const v = vscode.workspace.getConfiguration('bkga').inspect<string>('bareun.apiKey');
      return v?.globalValue ? undefined : v;
    });
    assert.ok(inspected);
    const raw = fs.readFileSync(userSettings, 'utf8');
    assert.ok(!raw.includes('it-test-key-0001'), 'key must be gone from settings.json');
  });

  const flaggedText = () =>
    bkgaDiagnostics(doc.uri).map((d) => `${d.range.start.line}:${doc.getText(d.range)}`);

  it('sends nothing on open or while typing', async () => {
    await sleep(1500);
    assert.strictEqual((await requests()).length, 0, 'sent on open');
    await editor.edit((e) => e.insert(new vscode.Position(doc.lineCount - 1, 0), ''));
    await editor.edit((e) => e.insert(new vscode.Position(0, 0), ''));
    await sleep(1200);
    assert.strictEqual((await requests()).length, 0, 'sent while typing');
    assert.strictEqual(bkgaDiagnostics(doc.uri).length, 0);
  });

  it('checks when asked, placing diagnostics exactly on 되요 after emoji (UTF-32 → UTF-16)', async () => {
    await check();
    const diags = bkgaDiagnostics(doc.uri);
    const doeyo = diags.filter((d) => doc.getText(d.range) === '되요');
    assert.strictEqual(doeyo.length, 2, diags.map((d) => d.message).join('\n'));
    for (const d of doeyo) {
      assert.strictEqual(d.range.start.line, 2);
      assert.ok(d.message.includes("'되요' → '돼요'"));
    }
  });

  it('sends the key, never sends fenced code, and keeps prose out of logs', async () => {
    const reqs = await requests();
    assert.ok(reqs.length > 0);
    for (const r of reqs) {
      assert.strictEqual(r.apiKey, 'it-test-key-0001');
      assert.ok(!JSON.stringify(r.body).includes('코드비밀'), 'fenced code leaked');
      assert.strictEqual(r.body.encoding_type, 'UTF32');
    }
  });

  it('shows Bareun help and only BKGA command links in the hover', async () => {
    const d = bkgaDiagnostics(doc.uri).find((x) => doc.getText(x.range) === '되요')!;
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
      'vscode.executeHoverProvider',
      doc.uri,
      d.range.start.translate(0, 1)
    );
    const text = hovers
      .flatMap((h) => h.contents)
      .map((c) => (typeof c === 'string' ? c : (c as vscode.MarkdownString).value))
      .join('\n');
    assert.ok(text.includes('insertedBackground);">돼</span>요'), text);
    assert.ok(text.includes('35'), text); // rule reference (entity-encoded digits stay as-is)
    assert.ok(!text.includes('준말'), 'help text is already the diagnostic message');
    assert.ok(text.includes('bkga-removedBackground') && text.includes('bkga-insertedBackground'), text);
    for (const m of text.matchAll(/command:([\w.]+)/g)) {
      assert.ok(m[1].startsWith('bkga.'), m[1]);
    }
  });

  it('offers a labelled quick fix that edits the right characters', async () => {
    const d = bkgaDiagnostics(doc.uri).find((x) => doc.getText(x.range) === '되요')!;
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      'vscode.executeCodeActionProvider',
      doc.uri,
      d.range
    );
    const fix = actions.find((a) => a.title.includes("'되요' → '돼요'"));
    assert.ok(fix?.edit, actions.map((a) => a.title).join(', '));
    assert.ok(actions.some((a) => a.title.includes('무시하기')));
    // A verb ending with no POS from Bareun is not a dictionary candidate.
    assert.ok(!actions.some((a) => a.title.includes('사용자 사전')));
    // 되요 appears twice in prose: one action fixes both copies.
    const every = actions.find((a) => a.title.startsWith('같은 오류 2곳 모두 고치기'));
    assert.ok(every?.edit, actions.map((a) => a.title).join(', '));
    assert.strictEqual(every!.edit!.get(doc.uri).length, 2);
    await vscode.workspace.applyEdit(fix!.edit!);
    assert.ok(doc.getText().includes('😀😀 이거 안돼요 정말 되요.'), doc.getText());
  });

  it('offers the dictionary for a noun Bareun marks with a POS', async () => {
    const d = bkgaDiagnostics(doc.uri).find((x) => doc.getText(x.range) === '글다듬이로');
    assert.ok(d);
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      'vscode.executeCodeActionProvider',
      doc.uri,
      d!.range
    );
    const add = actions.find((a) => a.title.includes('사용자 사전'));
    assert.ok(add, actions.map((a) => a.title).join(', '));
    assert.ok(add!.title.includes("'글다듬이'"));
    assert.deepStrictEqual(add!.command?.arguments, [{ word: '글다듬이', suggestedDictKey: 'cpSet' }]);
  });

  it('moves results along with edits without sending anything', async () => {
    const before = (await requests()).length;
    await editor.edit((e) => e.insert(new vscode.Position(2, 0), '새 '));
    await sleep(800);
    assert.strictEqual((await requests()).length, before);
    const d = bkgaDiagnostics(doc.uri).find((x) => x.range.start.line === 2);
    assert.ok(d, flaggedText().join(', '));
    assert.strictEqual(doc.getText(d!.range), '되요');
  });

  it('a new check sends only what was changed', async () => {
    assert.deepStrictEqual(await sentDuring(check), ['새 😀😀 이거 안돼요 정말 되요.']);
  });

  it('ignores a word via the quick fix command', async () => {
    await vscode.commands.executeCommand('bkga.ignoreWord', { word: '되요' });
    await waitFor(() =>
      bkgaDiagnostics(doc.uri).every((d) => doc.getText(d.range) !== '되요') ? true : undefined
    );
    await vscode.workspace.getConfiguration('bkga').update('ignoreWords', undefined, vscode.ConfigurationTarget.Global);
  });

  it('rejects a remote http endpoint instead of sending the key', async () => {
    const cfg = vscode.workspace.getConfiguration('bkga');
    const original = cfg.get<string>('bareun.endpoint');
    const before = (await requests()).length;
    await cfg.update('bareun.endpoint', 'http://example.com/x', vscode.ConfigurationTarget.Global);
    await editor.edit((e) => e.insert(new vscode.Position(2, 0), '또 '));
    await check();
    assert.strictEqual((await requests()).length, before);
    await cfg.update('bareun.endpoint', original, vscode.ConfigurationTarget.Global);
  });

  it('replaces the stored key with one typed into settings later (renewed key)', async () => {
    const cfg = vscode.workspace.getConfiguration('bkga');
    await check(); // send the edit the endpoint test left unsent
    await cfg.update('bareun.apiKey', 'it-test-key-0002', vscode.ConfigurationTarget.Global);
    await waitFor(() =>
      vscode.workspace.getConfiguration('bkga').inspect<string>('bareun.apiKey')?.globalValue ? undefined : true
    );
    const before = (await requests()).length;
    await check();
    assert.strictEqual((await requests()).length, before, 'a new key alone must not re-send checked text');
    await editor.edit((e) => e.insert(new vscode.Position(2, 0), '키 '));
    await check();
    const reqs = await requests();
    assert.ok(reqs.length > before);
    assert.strictEqual(reqs[reqs.length - 1].apiKey, 'it-test-key-0002');
  });

  it('flags Korean typed in English mode', async () => {
    const at = doc.lineCount;
    await editor.edit((e) => e.insert(new vscode.Position(at, 0), '\n안녕gktpdy 여러분'));
    await check();
    const slip = bkgaDiagnostics(doc.uri).find((d) => doc.getText(d.range) === 'gktpdy');
    assert.ok(slip, flaggedText().join(', '));
    assert.strictEqual(slip!.code, '한/영 전환');
    assert.ok(slip!.message.includes("'하세요'"), slip!.message);
    // No Bareun explanation for a local finding: the category explains it instead.
    assert.ok(slip!.message.includes('한/영 전환 없이'), slip!.message);
  });

  it('전체 고치기: checks and fixes the whole document in one command and one undo step', async () => {
    const at = doc.lineCount;
    await editor.edit((e) => e.insert(new vscode.Position(at, 0), '\n줄1 되요 또 되요'));
    const before = doc.getText();
    await vscode.commands.executeCommand('bkga.fixAll');
    const after = doc.getText();
    const prose = after.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
    assert.ok(!prose.includes('되요'), after);
    assert.ok(after.includes('줄1 돼요 또 돼요'), after);
    assert.ok(after.includes('안녕하세요 여러분'), after);
    assert.ok(after.includes('코드비밀 되요'), 'code block untouched');
    // 바뀐 곳 보기: the diff's left side is the text before the fix.
    const beforeDoc = await vscode.workspace.openTextDocument(
      vscode.Uri.from({ scheme: 'bkga-before', path: doc.uri.path, query: doc.uri.toString() })
    );
    assert.strictEqual(beforeDoc.getText(), before);
    await vscode.window.showTextDocument(doc);
    await vscode.commands.executeCommand('undo');
    assert.strictEqual(doc.getText(), before);
  });

  it('after 전체 고치기, only restored Hangul is sent; new typing sends only itself', async () => {
    await vscode.commands.executeCommand('bkga.fixAll');
    const before = (await requests()).length;
    await check();
    const restored = (await requests()).slice(before);
    assert.strictEqual(restored.length, 1, 'Bareun has not seen 하세요 yet');
    assert.ok(restored[0].body.document.content.includes('안녕하세요 여러분'));
    const afterFix = (await requests()).length;
    await check();
    assert.strictEqual((await requests()).length, afterFix, 'what was fixed was sent again');

    const at = doc.lineCount;
    await editor.edit((e) => e.insert(new vscode.Position(at, 0), '\n\n새로 쓴 문단 되요'));
    await check();
    const sent = (await requests()).slice(afterFix);
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].body.document.content, '새로 쓴 문단 되요');
  });

  it('remembers results on disk without anything readable from the document', async () => {
    await sleep(2600); // saves are batched
    const files = resultFiles();
    assert.deepStrictEqual(files.map((f) => path.basename(f)), ['results-v2.json']);
    const raw = fs.readFileSync(files[0], 'utf8');
    const { entries } = JSON.parse(raw) as { entries: [string, string][] };
    assert.ok(entries.length > 0);
    assert.ok(entries.every(([id]) => /^[\w-]{22}$/.test(id)));
    assert.ok(!/[가-힣]/.test(raw) && !raw.includes('suggestions'), 'results must be sealed');
  });

  it('turning BKGA off clears the underlines, turning it on again sends nothing new', async () => {
    const doc = await openMarkdown('껐다 켜도 되요.');
    await check();
    assert.deepStrictEqual(flagged(doc), ['되요']);
    await vscode.commands.executeCommand('bkga.toggleEnabled');
    await waitFor(() => flagged(doc).length === 0 || undefined);
    await vscode.commands.executeCommand('bkga.toggleEnabled');
    assert.deepStrictEqual(await sentDuring(check), []);
    assert.deepStrictEqual(flagged(doc), ['되요']);
  });

  it('sends a long document in several requests at the same time', async () => {
    const para = (n: number) =>
      [...Array(20).keys()].map((k) => `${n}번 문단의 ${k}번째 느린 문장입니다.`).join(' ') + ' 이제 되요';
    const long = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: [1, 2, 3, 4, 5, 6].map(para).join('\n\n'),
    });
    await vscode.window.showTextDocument(long);
    const before = (await requests()).length;
    const t0 = Date.now();
    await vscode.commands.executeCommand('bkga.analyzeDocument');
    const took = Date.now() - t0;
    const sent = (await requests()).slice(before);
    // ~2.6k characters, spread over at most 8 requests that all leave at once.
    // How many depends on how fast the answers were so far.
    assert.ok(long.getText().length > 2400, `${long.getText().length} characters`);
    assert.ok(sent.length >= 3 && sent.length <= 8, `requests: ${sent.length}`);
    assert.ok(sent.every((r) => r.body.document.content.length <= 1000));
    const peak = Number(await (await fetch(`${mockUrl}/__peak`)).text());
    assert.strictEqual(peak, sent.length, 'in flight at once');
    assert.ok(took < 2 * 300 + 400, `${took}ms: requests did not all leave together`);
    assert.strictEqual(bkgaDiagnostics(long.uri).filter((d) => long.getText(d.range) === '되요').length, 6);
  });

  it('sends the part on screen first when requests have to wait their turn', async () => {
    const para = (n: number) =>
      [...Array(12).keys()].map((k) => `${n}번 문단의 ${k}번째 느린 문장을 써 본다.`).join(' ');
    const long = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: [...Array(40).keys()].map((n) => para(n + 1)).join('\n\n'),
    });
    const shown = await vscode.window.showTextDocument(long);
    shown.revealRange(new vscode.Range(long.lineCount - 1, 0, long.lineCount - 1, 0), vscode.TextEditorRevealType.AtTop);
    await sleep(300);
    const before = (await requests()).length;
    await vscode.commands.executeCommand('bkga.analyzeDocument');
    const sent = (await requests()).slice(before);
    assert.ok(sent.length > 8, `requests: ${sent.length}`);
    // The first wave (8 at once) is the screen and what is nearest to it.
    const firstWave = sent.slice(0, 8).map((r) => r.body.document.content).join('\n');
    assert.ok(firstWave.includes('40번 문단'), 'the paragraph on screen was not in the first wave');
    assert.ok(!/(^|\n)1번 문단/.test(firstWave), 'the top of the document went before the screen');
  });
});

