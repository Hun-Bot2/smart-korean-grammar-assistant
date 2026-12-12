import * as assert from 'assert';
import * as fs from 'fs';
import * as vscode from 'vscode';

const port = process.env.BKGA_MOCK_PORT;

async function requests(): Promise<any[]> {
  const res = await fetch(`http://127.0.0.1:${port}/__requests`);
  return (await res.json()) as any[];
}

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, ms = 10000): Promise<T> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const v = await fn();
    if (v) {
      return v;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
}

const bkgaDiagnostics = (uri: vscode.Uri) =>
  vscode.languages.getDiagnostics(uri).filter((d) => d.source === 'BKGA');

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
    editor = await vscode.window.showTextDocument(doc);
  });

  it('moves the legacy settings key into SecretStorage', async () => {
    const inspected = await waitFor(() => {
      const v = vscode.workspace.getConfiguration('bkga').inspect<string>('bareun.apiKey');
      return v?.globalValue ? undefined : v;
    });
    assert.ok(inspected);
    const raw = fs.readFileSync(process.env.BKGA_USER_SETTINGS!, 'utf8');
    assert.ok(!raw.includes('it-test-key-0001'), 'key must be gone from settings.json');
  });

  it('places diagnostics exactly on 되요 after emoji (UTF-32 → UTF-16)', async () => {
    const diags = await waitFor(() => {
      const d = bkgaDiagnostics(doc.uri);
      return d.length > 0 ? d : undefined;
    });
    const doeyo = diags.filter((d) => doc.getText(d.range) === '되요');
    assert.strictEqual(doeyo.length, 2, diags.map((d) => d.message).join('\n'));
    for (const d of doeyo) {
      assert.strictEqual(doc.getText(d.range), '되요');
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

  it('re-analyses only the changed paragraph', async () => {
    const before = (await requests()).length;
    await waitFor(() => (bkgaDiagnostics(doc.uri).length === 2 ? true : undefined));
    const after = await requests();
    const newOnes = after.slice(before);
    assert.ok(newOnes.length <= 1);
    for (const r of newOnes) {
      assert.ok(!r.body.document.content.includes('테스트'), 'unchanged heading was re-sent');
    }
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
    await editor.edit((e) => e.insert(new vscode.Position(2, 0), '새 '));
    await new Promise((r) => setTimeout(r, 1500));
    assert.strictEqual((await requests()).length, before);
    await cfg.update('bareun.endpoint', original, vscode.ConfigurationTarget.Global);
  });

  it('replaces the stored key with one typed into settings later (renewed key)', async () => {
    const cfg = vscode.workspace.getConfiguration('bkga');
    await cfg.update('bareun.apiKey', 'it-test-key-0002', vscode.ConfigurationTarget.Global);
    await waitFor(() =>
      vscode.workspace.getConfiguration('bkga').inspect<string>('bareun.apiKey')?.globalValue ? undefined : true
    );
    const before = (await requests()).length;
    await editor.edit((e) => e.insert(new vscode.Position(2, 0), '또 '));
    const reqs = await waitFor(async () => {
      const all = await requests();
      return all.length > before ? all : undefined;
    });
    assert.strictEqual(reqs[reqs.length - 1].apiKey, 'it-test-key-0002');
  });

  it('flags Korean typed in English mode and fixes it from the keyboard', async () => {
    const line = doc.lineCount;
    await editor.edit((e) => e.insert(new vscode.Position(line, 0), '\n안녕gktpdy 여러분\n'));
    const slip = await waitFor(() =>
      bkgaDiagnostics(doc.uri).find((d) => doc.getText(d.range) === 'gktpdy')
    );
    assert.strictEqual(slip.code, '한/영 전환');
    assert.ok(slip.message.includes("'하세요'"), slip.message);

    editor.selection = new vscode.Selection(slip.range.start, slip.range.start);
    await vscode.commands.executeCommand('bkga.fixAtCursor');
    assert.ok(doc.lineAt(slip.range.start.line).text.startsWith('안녕하세요 여러분'));
  });

  it('moves between issues with the keyboard', async () => {
    editor.selection = new vscode.Selection(0, 0, 0, 0);
    await waitFor(() => (bkgaDiagnostics(doc.uri).length > 0 ? true : undefined));
    await vscode.commands.executeCommand('bkga.nextIssue');
    const selected = doc.getText(editor.selection);
    assert.ok(
      bkgaDiagnostics(doc.uri).some((d) => doc.getText(d.range) === selected && selected.length > 0),
      `selected '${selected}'`
    );
  });

  const flaggedText = () =>
    bkgaDiagnostics(doc.uri).map((d) => `${d.range.start.line}:${doc.getText(d.range)}`);

  it('fixes every issue on the current line in one keystroke', async () => {
    const at = doc.lineCount;
    await editor.edit((e) => e.insert(new vscode.Position(at, 0), '\n줄1 되요 또 되요\n줄2 되요\n'));
    const l1 = at; // the document has no trailing newline: the insert lands at the end of the last line
    await waitFor(() => (flaggedText().filter((t) => t.startsWith(`${l1}:`)).length === 2 ? true : undefined)).catch(() => {
      throw new Error(`flagged: ${flaggedText().join(", ")} / line ${l1}: ${doc.lineAt(l1).text}`);
    });
    editor.selection = new vscode.Selection(l1, 0, l1, 0);
    await vscode.commands.executeCommand('bkga.fixLine');
    assert.strictEqual(doc.lineAt(l1).text, '줄1 돼요 또 돼요');
    assert.strictEqual(doc.lineAt(l1 + 1).text, '줄2 되요', 'other lines untouched');
  });

  it('fixes the whole document in one keystroke and one undo step', async () => {
    await waitFor(() => (flaggedText().some((t) => t.endsWith(':되요')) ? true : undefined));
    const before = doc.getText();
    await vscode.commands.executeCommand('bkga.fixAll');
    const after = doc.getText();
    assert.ok(!after.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '').includes('되요'), after);
    assert.ok(after.includes('코드비밀 되요'), 'code block untouched');
    await vscode.window.showTextDocument(doc);
    await vscode.commands.executeCommand('undo');
    assert.strictEqual(doc.getText(), before);
  });
});
