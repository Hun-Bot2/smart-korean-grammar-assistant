import * as vscode from 'vscode';
import { setUserAgentVersion } from './bareunClient';
import { BkgaCodeActionProvider } from './codeActions';
import { configTarget, getConfig } from './config';
import { ANALYSIS_DEBOUNCE_MS, BAREUN_SIGNUP_URL } from './constants';
import { Credentials } from './credentials';
import { CustomDictionaryService } from './customDictionary';
import { DICT_CATEGORY_LABELS, DICT_KEYS, DictKey, isDictKey, validateDictWord } from './customDictionaryMeta';
import { CustomDictionaryPanel } from './customDictionaryPanel';
import { CursorActions } from './cursorActions';
import { applyDecorations, applyInlineHints, clearDecorations, disposeDecorations } from './decorations';
import { DiagnosticsManager } from './diagnostics';
import { BkgaHoverProvider } from './hoverProvider';
import { initLogger, log } from './logger';
import { applySuggestion, reviewAndApply } from './review';
import { StatusBarManager } from './status';

const MARKDOWN: vscode.DocumentSelector = [
  { language: 'markdown', scheme: 'file' },
  { language: 'markdown', scheme: 'untitled' },
];

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const sub = (...d: vscode.Disposable[]) => context.subscriptions.push(...d);

  sub(initLogger());
  setUserAgentVersion(String(context.extension.packageJSON.version ?? 'dev'));

  const credentials = new Credentials(context.secrets);
  const manager = new DiagnosticsManager(credentials);
  const dictionary = new CustomDictionaryService(credentials);
  const status = new StatusBarManager();
  const cursor = new CursorActions(manager);
  sub(credentials, manager, dictionary, status, { dispose: disposeDecorations });

  // ---- rendering --------------------------------------------------------

  const render = (uri?: vscode.Uri) => {
    for (const editor of vscode.window.visibleTextEditors) {
      if (uri && editor.document.uri.toString() !== uri.toString()) {
        continue;
      }
      const state = manager.getState(editor.document.uri);
      if (state && ['ok', 'analyzing', 'error', 'noKey'].includes(state.status)) {
        const visible = cursor.issues(editor.document);
        const cfg = getConfig(editor.document.uri);
        applyDecorations(editor, visible, cfg.highlightCategories);
        applyInlineHints(editor, visible, cfg.inlineSuggestions);
      } else {
        clearDecorations(editor);
      }
    }
    const active = vscode.window.activeTextEditor?.document;
    status.update(
      active && manager.getState(active.uri),
      !!active && active.languageId === 'markdown',
      active ? manager.getDiagnostics(active.uri).length : 0
    );
  };
  sub(manager.onDidChangeState(render));

  // ---- scheduling -------------------------------------------------------

  const timers = new Map<string, NodeJS.Timeout>();
  const schedule = (doc: vscode.TextDocument, delay = ANALYSIS_DEBOUNCE_MS) => {
    const key = doc.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        if (!doc.isClosed) {
          void manager.analyze(doc);
        }
      }, delay)
    );
  };
  sub({ dispose: () => timers.forEach((t) => clearTimeout(t)) });

  const analyzeIfNeeded = (doc: vscode.TextDocument) => {
    if (doc.languageId !== 'markdown') {
      return;
    }
    const state = manager.getState(doc.uri);
    if (!state || state.version !== doc.version || state.status === 'noKey') {
      schedule(doc, 0);
    }
  };

  const reanalyzeVisible = () => {
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.languageId === 'markdown') {
        schedule(editor.document, 0);
      }
    }
  };

  sub(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor) {
        analyzeIfNeeded(editor.document);
      }
      render();
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => render()),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (e.textEditor.document.languageId === 'markdown') {
        applyInlineHints(
          e.textEditor,
          cursor.issues(e.textEditor.document),
          getConfig(e.textEditor.document.uri).inlineSuggestions
        );
      }
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length > 0 && e.document.languageId === 'markdown') {
        schedule(e.document);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      clearTimeout(timers.get(doc.uri.toString()));
      manager.clear(doc.uri);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('bkga')) {
        return;
      }
      if (e.affectsConfiguration('bkga.customDictionary')) {
        CustomDictionaryPanel.refresh();
      }
      if (e.affectsConfiguration('bkga.bareun.apiKey')) {
        // Someone typed a key into settings (old habit, or a v1 window): move it now.
        void credentials.migrateFromSettings();
      }
      if (e.affectsConfiguration('bkga.bareun.endpoint') || e.affectsConfiguration('bkga.customDictionary.enabled') || e.affectsConfiguration('bkga.customDictionary.domainName')) {
        manager.invalidateCache();
      }
      // Filters only: re-render from cache, no network.
      for (const editor of vscode.window.visibleTextEditors) {
        manager.refilter(editor.document);
      }
      reanalyzeVisible();
    }),
    credentials.onDidChange(() => {
      manager.invalidateCache();
      reanalyzeVisible();
    }),
    dictionary.onDidSync(() => {
      manager.invalidateCache();
      CustomDictionaryPanel.refresh();
      reanalyzeVisible();
    })
  );

  // ---- providers --------------------------------------------------------

  sub(
    vscode.languages.registerCodeActionsProvider(MARKDOWN, new BkgaCodeActionProvider(manager), {
      providedCodeActionKinds: BkgaCodeActionProvider.providedCodeActionKinds,
    }),
    vscode.languages.registerHoverProvider(MARKDOWN, new BkgaHoverProvider(manager, dictionary))
  );

  // ---- commands ---------------------------------------------------------

  const command = (id: string, fn: (...args: any[]) => unknown) =>
    sub(vscode.commands.registerCommand(id, fn));

  command('bkga.setApiKey', async () => {
    const key = await vscode.window.showInputBox({
      title: '바른 API 키 설정',
      prompt: `bareun.ai에서 발급받은 API 키를 붙여넣으세요. 키는 OS 보안 저장소에만 저장됩니다.`,
      password: true,
      ignoreFocusOut: true,
      placeHolder: 'koba-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX',
      validateInput: (v) => {
        const t = v.trim();
        if (!t) {
          return '키를 입력하세요.';
        }
        return /^[\x21-\x7e]{8,256}$/.test(t) ? undefined : '공백이나 특수 문자가 섞여 있습니다. 키만 붙여넣으세요.';
      },
    });
    if (key === undefined) {
      return;
    }
    await credentials.setApiKey(key);
    vscode.window.setStatusBarMessage('$(key) BKGA: API 키를 저장했습니다', 3000);
  });

  command('bkga.clearApiKey', async () => {
    const yes = '삭제';
    const choice = await vscode.window.showWarningMessage('BKGA: 저장된 바른 API 키를 삭제할까요?', { modal: true }, yes);
    if (choice === yes) {
      await credentials.clearApiKey();
      vscode.window.setStatusBarMessage('BKGA: API 키를 삭제했습니다', 3000);
    }
  });

  const openWalkthrough = () =>
    vscode.commands.executeCommand(
      'workbench.action.openWalkthrough',
      `${context.extension.id}#bkga.gettingStarted`,
      false
    );
  command('bkga.openWalkthrough', openWalkthrough);

  command('bkga.getApiKey', () => vscode.env.openExternal(vscode.Uri.parse(BAREUN_SIGNUP_URL)));

  command('bkga.openSettings', () =>
    vscode.commands.executeCommand('workbench.action.openSettings', '@ext:Hun-Bot.bareun-korean-grammar-assistant')
  );

  command('bkga.showOutput', () => vscode.commands.executeCommand('workbench.actions.view.problems'));

  command('bkga.showLog', () => log.show());

  command('bkga.toggleEnabled', async () => {
    const current = getConfig().enabled;
    await vscode.workspace.getConfiguration('bkga').update('enabled', !current, configTarget('bkga', 'enabled'));
    vscode.window.setStatusBarMessage(`BKGA: ${current ? '꺼짐' : '켜짐'}`, 3000);
  });

  command('bkga.analyzeDocument', () => {
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc || !manager.shouldAnalyze(doc)) {
      vscode.window.showWarningMessage('BKGA: 이 문서는 검사 대상이 아닙니다 (Markdown, bkga.includePaths 확인).');
      return;
    }
    manager.invalidateCache();
    schedule(doc, 0);
  });

  command('bkga.fixSelection', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty) {
      vscode.window.showWarningMessage('BKGA: 고칠 텍스트를 먼저 선택하세요.');
      return;
    }
    return reviewAndApply(manager, editor, editor.selection);
  });

  // Review list: the selection if there is one, otherwise the whole document.
  command('bkga.fixDocument', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return;
    }
    return reviewAndApply(manager, editor, editor.selection.isEmpty ? undefined : editor.selection);
  });

  // One keystroke, no list: everything in the document.
  command('bkga.fixAll', () => {
    const editor = vscode.window.activeTextEditor;
    return editor ? reviewAndApply(manager, editor, undefined, false) : undefined;
  });

  // Every issue on the cursor's line (or on the selected lines), no list.
  command('bkga.fixLine', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return;
    }
    const doc = editor.document;
    const first = Math.min(...editor.selections.map((s) => s.start.line));
    const last = Math.max(...editor.selections.map((s) => s.end.line));
    const lines = new vscode.Range(first, 0, last, doc.lineAt(last).text.length);
    return reviewAndApply(manager, editor, lines, false);
  });

  command('bkga.applySuggestion', applySuggestion);

  const withEditor = (fn: (editor: vscode.TextEditor) => unknown) => () => {
    const editor = vscode.window.activeTextEditor;
    return editor && editor.document.languageId === 'markdown' ? fn(editor) : undefined;
  };
  command('bkga.fixAtCursor', withEditor((e) => cursor.fix(e)));
  command('bkga.nextIssue', withEditor((e) => cursor.go(e, 1)));
  command('bkga.previousIssue', withEditor((e) => cursor.go(e, -1)));
  command('bkga.ignoreAtCursor', withEditor((e) => cursor.ignore(e)));
  command('bkga.addWordAtCursor', withEditor((e) => cursor.addToDictionary(e)));

  command('bkga.ignoreWord', async (raw: unknown) => {
    const payload = (Array.isArray(raw) ? raw[0] : raw) as { word?: unknown } | undefined;
    const checked = validateDictWord(payload?.word);
    if (!checked.ok) {
      return;
    }
    const config = vscode.workspace.getConfiguration('bkga');
    const words = getConfig().ignoreWords;
    if (!words.includes(checked.word)) {
      await config.update('ignoreWords', [...words, checked.word], configTarget('bkga', 'ignoreWords'));
    }
    vscode.window.setStatusBarMessage(`BKGA: '${checked.word}' 무시 (설정 bkga.ignoreWords)`, 3000);
  });

  const pickDictKey = async (word: string, suggested?: DictKey) => {
    const order = suggested ? [suggested, ...DICT_KEYS.filter((k) => k !== suggested)] : [...DICT_KEYS];
    const picked = await vscode.window.showQuickPick(
      order.map((key) => ({
        label: DICT_CATEGORY_LABELS[key].title,
        description: key === suggested ? '바른 추천' : DICT_CATEGORY_LABELS[key].subtitle,
        detail: DICT_CATEGORY_LABELS[key].helper,
        key,
      })),
      { title: `'${word}'을(를) 추가할 사전`, ignoreFocusOut: true }
    );
    return picked?.key;
  };

  const addWord = async (word: unknown, suggested?: DictKey) => {
    const checked = validateDictWord(word);
    if (!checked.ok) {
      vscode.window.showWarningMessage(`BKGA: ${checked.reason}`);
      return;
    }
    if (!(await dictionary.ensureReady())) {
      return;
    }
    const key = await pickDictKey(checked.word, suggested);
    if (key && (await dictionary.addEntry(checked.word, key))) {
      CustomDictionaryPanel.refresh();
      if ((await dictionary.sync({ silent: true })) === 'synced') {
        vscode.window.setStatusBarMessage(`$(check) BKGA: '${checked.word}' → ${DICT_CATEGORY_LABELS[key].title}`, 3000);
      }
    }
  };

  command('bkga.addWordToCustomDictionary', (raw: unknown) => {
    const payload = (Array.isArray(raw) ? raw[0] : raw) as
      | { word?: unknown; dictKey?: unknown; suggestedDictKey?: unknown }
      | undefined;
    const suggested = isDictKey(payload?.dictKey)
      ? payload?.dictKey
      : isDictKey(payload?.suggestedDictKey)
        ? payload?.suggestedDictKey
        : undefined;
    return addWord(payload?.word, suggested as DictKey | undefined);
  });

  command('bkga.addSelectionToCustomDictionary', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty) {
      vscode.window.showWarningMessage('BKGA: 사용자 사전에 넣을 텍스트를 선택하세요.');
      return;
    }
    return addWord(editor.document.getText(editor.selection));
  });

  command('bkga.removeWordFromCustomDictionary', async (raw: unknown) => {
    const payload = (Array.isArray(raw) ? raw[0] : raw) as { word?: unknown; dictKey?: unknown } | undefined;
    if (!isDictKey(payload?.dictKey)) {
      return;
    }
    if (await dictionary.removeEntry(payload?.word, payload.dictKey)) {
      CustomDictionaryPanel.refresh();
      await dictionary.sync({ silent: true });
    }
  });

  command('bkga.syncCustomDictionary', () => dictionary.sync());

  command('bkga.showCustomDictionary', () => CustomDictionaryPanel.render());

  command('bkga.debugStatus', async () => {
    const doc = vscode.window.activeTextEditor?.document;
    const state = doc && manager.getState(doc.uri);
    const cfg = getConfig(doc?.uri);
    log.info('=== BKGA status ===');
    log.info(`Enabled: ${cfg.enabled}`);
    log.info(`Endpoint: ${cfg.endpoint.trim() ? 'custom' : 'default'}`);
    log.info(`API key: ${(await credentials.getApiKey()) ? 'set' : 'not set'}`);
    log.info(`Document: ${doc ? `${doc.languageId}, analyzable=${manager.shouldAnalyze(doc)}` : 'none'}`);
    log.info(`State: ${state?.status ?? 'none'}, issues=${state?.issues.length ?? 0}`);
    log.show();
  });

  // ---- startup ----------------------------------------------------------

  await credentials.migrateFromSettings();

  if (!(await credentials.getApiKey()) && !context.globalState.get('bkga.walkthroughShown')) {
    await context.globalState.update('bkga.walkthroughShown', true);
    void openWalkthrough();
  }

  reanalyzeVisible();
  render();
}

export function deactivate(): void {
  // Everything is disposed through context.subscriptions.
}
