import * as vscode from 'vscode';
import { categoryInfo } from './core/categories';
import { nonOverlapping } from './core/textEdits';
import { DIAGNOSTIC_SOURCE, DiagnosticsManager, DocIssue } from './diagnostics';

interface ReviewItem extends vscode.QuickPickItem {
  issue: DocIssue;
}

/**
 * Fix every visible issue (in `within`, or the whole document) in one edit.
 * - review: list every change, pre-selected, and apply what the user keeps.
 * - otherwise apply at once; it is one undo step and the notice offers 되돌리기.
 */
export async function reviewAndApply(
  manager: DiagnosticsManager,
  editor: vscode.TextEditor,
  within?: vscode.Range,
  review = true
): Promise<void> {
  const doc = editor.document;
  if (!manager.shouldAnalyze(doc)) {
    vscode.window.showWarningMessage('BKGA: 이 문서는 검사 대상이 아닙니다 (Markdown, bkga.includePaths 확인).');
    return;
  }

  let state;
  // Always check the current text: this command is the moment it is sent.
  // Paragraphs already checked and unchanged come from the cache, not the network.
  state = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'BKGA: 바른으로 검사 중…' },
    () => manager.analyze(doc)
  );
  if (!state || (state.status !== 'ok' && state.status !== 'noKey')) {
    return;
  }
  if (state.status === 'noKey' && state.issues.length === 0) {
    // Only local checks ran; Bareun needs a key for the rest.
    vscode.commands.executeCommand('bkga.setApiKey');
    return;
  }
  const version = state.version;

  // Only issues that are currently shown (respecting ignore lists and filters).
  const visible = manager
    .getDiagnostics(doc.uri)
    .filter((d) => d.source === DIAGNOSTIC_SOURCE)
    .map((d) => manager.getIssue(d))
    .filter((i): i is DocIssue => !!i && i.suggestions.length > 0)
    .filter((i) => !within || within.contains(i.range));
  const issues = nonOverlapping(visible.map((i) => ({ ...i, text: i.suggestions[0] })));

  if (issues.length === 0) {
    vscode.window.setStatusBarMessage(
      within ? '$(check) BKGA: 선택 영역에 수정할 문제가 없습니다' : '$(check) BKGA: 수정할 문제가 없습니다',
      3000
    );
    return;
  }

  if (!review) {
    await applyAll(doc, issues, version);
    return;
  }

  const items: ReviewItem[] = issues.map((issue) => ({
    label: `${issue.original.trim() || '␣'}  →  ${issue.suggestions[0].trim() || '␣'}`,
    description: `${issue.range.start.line + 1}행 · ${categoryInfo(issue.category).label}`,
    detail: issue.help?.comment,
    picked: true,
    issue,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: `BKGA: ${items.length}개 제안 검토`,
    placeHolder: '적용할 수정만 남기고 Enter (Space로 선택/해제)',
    matchOnDescription: true,
    matchOnDetail: true,
    ignoreFocusOut: true,
  });
  if (!picked || picked.length === 0) {
    return;
  }
  if (doc.version !== version) {
    vscode.window.showWarningMessage('BKGA: 검토하는 동안 문서가 바뀌었습니다. 다시 실행해 주세요.');
    return;
  }

  const edit = new vscode.WorkspaceEdit();
  for (const { issue } of picked) {
    edit.replace(doc.uri, issue.range, issue.suggestions[0]);
  }
  if (await vscode.workspace.applyEdit(edit)) {
    vscode.window.setStatusBarMessage(`$(check) BKGA: ${picked.length}개 수정 (실행 취소: Cmd/Ctrl+Z)`, 4000);
  }
}

async function applyAll(
  doc: vscode.TextDocument,
  issues: readonly DocIssue[],
  version: number
): Promise<void> {
  if (doc.version !== version) {
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  for (const issue of issues) {
    edit.replace(doc.uri, issue.range, issue.suggestions[0]);
  }
  if (!(await vscode.workspace.applyEdit(edit))) {
    return;
  }
  const applied = doc.version;
  const undo = '되돌리기';
  // Not awaited: the command finishes now; the notice only offers the undo.
  void vscode.window.showInformationMessage(`BKGA: ${issues.length}개를 고쳤습니다.`, undo).then(async (choice) => {
    if (choice !== undo) {
      return;
    }
    // Undo only our edit: if the user has typed since, leave it to Cmd/Ctrl+Z.
    const editor = vscode.window.visibleTextEditors.find((e) => e.document === doc);
    if (editor && doc.version === applied) {
      await vscode.window.showTextDocument(doc, editor.viewColumn);
      await vscode.commands.executeCommand('undo');
    } else {
      vscode.window.setStatusBarMessage('BKGA: 그 뒤에 편집한 내용이 있어 Cmd/Ctrl+Z로 되돌려 주세요', 4000);
    }
  });
}

export interface ApplySuggestionArgs {
  uri: string;
  version: number;
  start: number;
  end: number;
  original: string;
  replacement: string;
}

/** Hover "수정" link. Refuses if the text under the range is no longer what was flagged. */
export async function applySuggestion(raw: unknown): Promise<void> {
  const args = (Array.isArray(raw) ? raw[0] : raw) as Partial<ApplySuggestionArgs> | undefined;
  if (
    !args ||
    typeof args.uri !== 'string' ||
    typeof args.start !== 'number' ||
    typeof args.end !== 'number' ||
    typeof args.original !== 'string' ||
    typeof args.replacement !== 'string'
  ) {
    return;
  }
  const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === args.uri);
  if (!doc || args.start < 0 || args.end < args.start || args.end > doc.getText().length) {
    return;
  }
  const range = new vscode.Range(doc.positionAt(args.start), doc.positionAt(args.end));
  if (doc.getText(range) !== args.original) {
    vscode.window.setStatusBarMessage('BKGA: 텍스트가 바뀌어 수정을 적용하지 않았습니다', 3000);
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, range, args.replacement);
  await vscode.workspace.applyEdit(edit);
}
