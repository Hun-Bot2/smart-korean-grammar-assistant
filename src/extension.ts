import * as vscode from 'vscode';
import { setUserAgentVersion } from './bareun/client';
import { Credentials } from './bareun/credentials';
import { Checker } from './check/checker';
import { DocumentIssues } from './check/documentIssues';
import { IgnoredSentences } from './check/ignoredSentences';
import { ResultStore } from './check/resultStore';
import { registerCommands } from './commands';
import { getConfig } from './config';
import { describeError } from './core/bareunError';
import { LANGUAGES } from './core/documentKind';
import { CustomDictionaryPanel } from './dictionary/panel';
import { CustomDictionaryService } from './dictionary/service';
import { initLogger, log } from './logger';
import { BkgaCodeActionProvider } from './ui/codeActions';
import { applyDecorations, applyIgnoredMarks, applyInlineHints, clearDecorations, disposeDecorations } from './ui/decorations';
import { registerFixFeedback } from './ui/fixFeedback';
import { BkgaHoverProvider } from './ui/hover';
import { StatusBarManager } from './ui/status';

const DOCUMENTS: vscode.DocumentSelector = LANGUAGES.flatMap((language) => [
  { language, scheme: 'file' },
  { language, scheme: 'untitled' },
]);

let results: ResultStore | undefined;

/** Builds the parts and connects them; what they do is in their own files. */
export function activate(context: vscode.ExtensionContext): void {
  const own = <T extends vscode.Disposable>(part: T): T => {
    context.subscriptions.push(part);
    return part;
  };

  own(initLogger());
  const version = String(context.extension.packageJSON.version ?? 'dev');
  setUserAgentVersion(version);

  const credentials = own(new Credentials(context.secrets));
  const store = own(new ResultStore(context.globalStorageUri, () => getConfig().rememberResults));
  const ignored = own(new IgnoredSentences(context.globalState));
  const documents = own(new DocumentIssues((doc) => ignored.in(doc)));
  const dictionary = own(new CustomDictionaryService(credentials, context.globalState));
  const checker = own(new Checker(credentials, store, documents, dictionary, ignored));
  const status = own(new StatusBarManager());
  results = store;

  own({ dispose: disposeDecorations });
  own(registerFixFeedback());
  own({ dispose: () => CustomDictionaryPanel.close() });
  own(
    registerCommands({ extensionId: context.extension.id, version, credentials, results: store, documents, checker, dictionary, ignored })
  );
  own(
    vscode.languages.registerCodeActionsProvider(DOCUMENTS, new BkgaCodeActionProvider(documents), {
      providedCodeActionKinds: BkgaCodeActionProvider.providedCodeActionKinds,
    })
  );
  own(vscode.languages.registerHoverProvider(DOCUMENTS, new BkgaHoverProvider(documents, dictionary)));

  // ---- drawing ------------------------------------------------------------

  const draw = (uri?: vscode.Uri) => {
    for (const editor of vscode.window.visibleTextEditors) {
      const { document } = editor;
      if (uri && document.uri.toString() !== uri.toString()) {
        continue;
      }
      const { shown, ignored: leftAlone } = documents.get(document.uri) ?? {};
      if (shown && leftAlone) {
        const config = getConfig(document.uri);
        applyIgnoredMarks(editor, leftAlone);
        applyDecorations(editor, shown, config.highlightCategories);
        applyInlineHints(editor, shown, config.inlineSuggestions);
      } else {
        clearDecorations(editor);
      }
    }
    const active = vscode.window.activeTextEditor?.document;
    if (active && checker.canCheck(active)) {
      status.show(documents.get(active.uri), getConfig(active.uri).enabled);
    } else {
      status.hide();
    }
  };
  own(documents.onDidChange(draw));
  own(dictionary.onDidSync(() => CustomDictionaryPanel.refresh()));
  own(ignored.onDidChange(() => vscode.workspace.textDocuments.forEach((doc) => documents.refresh(doc))));
  own(vscode.window.onDidChangeActiveTextEditor(() => draw()));
  own(vscode.window.onDidChangeVisibleTextEditors(() => draw()));
  own(
    vscode.window.onDidChangeTextEditorSelection(({ textEditor: editor }) => {
      const shown = documents.get(editor.document.uri)?.shown;
      if (shown) {
        applyInlineHints(editor, shown, getConfig(editor.document.uri).inlineSuggestions);
      }
    })
  );

  // ---- events -------------------------------------------------------------
  // Nothing is sent while typing or on open: text goes to Bareun only when the
  // user runs 검사 or 전체 고치기. Edits just move the existing results along.

  own(vscode.workspace.onDidChangeTextDocument((e) => e.contentChanges.length > 0 && documents.followEdit(e)));
  own(vscode.workspace.onDidCloseTextDocument((doc) => checker.forget(doc.uri)));
  own(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('bkga')) {
        return;
      }
      if (e.affectsConfiguration('bkga.bareun.apiKey')) {
        // Someone typed a key into settings (old habit, or a v1 window): move it now.
        void credentials.moveFromSettings();
      }
      if (e.affectsConfiguration('bkga.rememberResults')) {
        void store.persistChanged();
      }
      if (e.affectsConfiguration('bkga.enabled')) {
        checker.stopDisabled();
      }
      if (e.affectsConfiguration('bkga.customDictionary') || e.affectsConfiguration('bkga.ignoreWords')) {
        CustomDictionaryPanel.refresh();
      }
      // Endpoint, options and dictionary are part of every stored result's key, so only
      // filters and looks are applied again: no network.
      for (const doc of vscode.workspace.textDocuments) {
        documents.refresh(doc);
      }
      draw();
    })
  );
  own(
    credentials.onDidChange(async () => {
      if (await credentials.getApiKey()) {
        for (const doc of vscode.workspace.textDocuments) {
          const state = documents.get(doc.uri);
          if (state?.status === 'noKey' || state?.error?.kind === 'auth') {
            documents.setStatus(doc, 'idle');
          }
        }
      }
    })
  );

  start(context, credentials).catch((err) => log.error(`시작하는 중에 오류가 났습니다: ${describeError(err)}`));
  draw();
}

/** What may take a while (keychain, files, questions) must not hold up activation. */
async function start(context: vscode.ExtensionContext, credentials: Credentials): Promise<void> {
  await credentials.moveFromSettings();
  await credentials.warnAboutWorkspaceKeys();
  if (!(await credentials.getApiKey()) && !context.globalState.get('bkga.walkthroughShown')) {
    await context.globalState.update('bkga.walkthroughShown', true);
    await vscode.commands.executeCommand('bkga.openWalkthrough');
  }
}

/** The rest is disposed through context.subscriptions. */
export function deactivate(): Promise<void> | undefined {
  return results?.flush();
}
