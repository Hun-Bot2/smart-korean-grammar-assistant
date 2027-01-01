import * as vscode from 'vscode';
import { Checker } from '../check/checker';
import { categoryInfo } from '../core/categories';
import { nonOverlapping } from '../core/textEdits';
import { flashStatus, notify } from '../notify';
import { checkNow } from './checkCommand';
import { applyFixes, clearFixMarks, Fix } from './fixFeedback';
import { effort, suggested } from './labels';

/**
 * Check the current text (or what is `within`) and fix what is found there in
 * one edit, which is one undo step. With `review` the user first picks from a
 * list of all changes.
 */
export async function checkAndFix(
  checker: Checker,
  editor: vscode.TextEditor,
  options: { within?: vscode.Range; review: boolean }
): Promise<void> {
  const doc = editor.document;
  clearFixMarks(doc);
  // Always check first: text already checked and unchanged comes from the
  // stored results, not the network.
  const { within } = options;
  const again = () => checkAndFix(checker, editor, options);
  const state = await checkNow(checker, doc, again, within);
  if (!state) {
    return;
  }
  const { version, shown, cost } = state;
  const took = cost && effort(cost);
  let fixes: Fix[] = nonOverlapping(
    shown
      .filter((i) => i.suggestions.length > 0 && touches(i.range, within))
      .map((i) => ({ ...i, text: i.suggestions[0] }))
  );
  if (fixes.length === 0) {
    const none = `$(check) BKGA: ${within ? '선택한 부분에 ' : ''}고칠 곳이 없습니다`;
    flashStatus([none, took].filter(Boolean).join(' · '));
    return;
  }
  if (options.review) {
    fixes = await pick(fixes);
  }
  if (fixes.length === 0) {
    return;
  }
  if (doc.version !== version) {
    notify('warning', '그사이 문서가 바뀌어 고치지 않았습니다.', { '다시 검사': again });
    return;
  }
  const before = doc.getText();
  if (await applyFixes(doc, fixes, took)) {
    checker.rememberFixed(doc, before, fixes);
  }
}

/** A word at the edge of the selection counts as selected, one that only borders on it does not. */
function touches(range: vscode.Range, within: vscode.Range | undefined): boolean {
  const shared = within?.intersection(range);
  return !within || (shared !== undefined && (!shared.isEmpty || range.isEmpty));
}

async function pick(fixes: readonly Fix[]): Promise<Fix[]> {
  const items = fixes.map((fix) => ({
    label: `${fix.original.trim() || '␣'}  →  ${suggested(fix.text).trim() || '␣'}`,
    description: `${fix.range.start.line + 1}행 · ${categoryInfo(fix.category).label}`,
    detail: fix.help?.comment,
    picked: true,
    fix,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: `BKGA: 고칠 곳 ${items.length}곳`,
    placeHolder: '고치지 않을 곳은 Space로 빼고 Enter를 누르세요',
    matchOnDescription: true,
    matchOnDetail: true,
    ignoreFocusOut: true,
  });
  return nonOverlapping((picked ?? []).map((item) => item.fix));
}

/** Hover "고치기" link. Refuses if the text under the range is no longer what was flagged. */
export async function applySuggestion(raw: unknown): Promise<void> {
  const args = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | undefined;
  const { uri, start, end, original, replacement } = args ?? {};
  if (
    typeof uri !== 'string' ||
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    typeof original !== 'string' ||
    typeof replacement !== 'string'
  ) {
    return;
  }
  const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
  if (!doc) {
    return;
  }
  const range = new vscode.Range(doc.positionAt(start), doc.positionAt(end));
  if (doc.getText(range) !== original) {
    flashStatus('BKGA: 그사이 문장이 바뀌어 고치지 않았습니다. 다시 검사해 주세요.');
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, range, replacement);
  await vscode.workspace.applyEdit(edit);
}
