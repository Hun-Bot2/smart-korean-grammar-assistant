import * as vscode from 'vscode';
import { DocIssue, rangeOf } from '../check/documentIssues';
import { categoryInfo } from '../core/categories';
import { escapeMarkdown } from '../core/escape';
import { editedSpans } from '../core/followEdits';
import { OffsetEdit } from '../core/textEdits';
import { flashStatus, notify } from '../notify';
import { groupSummary, preview, suggested } from './labels';

/**
 * What happens right after 전체 고치기, so the user sees the result instead of
 * reading about it:
 * 1. every changed span lights up green and fades out (where it changed);
 * 2. a one-line summary with the count per category and what the check took,
 *    with 바뀐 곳 보기 (before/after diff) and 되돌리기;
 * 3. after the fade, each changed span keeps a quiet dotted green underline and
 *    a scrollbar mark; hovering it says what it was and why it changed. The
 *    marks go away on the next check or fix, or on undo.
 */

export type Fix = DocIssue & OffsetEdit;

/** Left side of the before/after diff: each document's text before its last fix. */
const SCHEME = 'bkga-before';
const snapshots = new Map<string, string>();
const snapshotChanged = new vscode.EventEmitter<vscode.Uri>();

const snapshotUri = (doc: vscode.TextDocument): vscode.Uri =>
  vscode.Uri.from({ scheme: SCHEME, path: doc.uri.path, query: doc.uri.toString() });

export function registerFixFeedback(): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, {
      onDidChange: snapshotChanged.event,
      provideTextDocumentContent: (uri) => snapshots.get(uri.query) ?? '',
    }),
    // After undo/redo the marks would sit on text that is no longer the fix.
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.reason !== undefined) {
        clearFixMarks(e.document);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      clearFixMarks(doc);
      snapshots.delete(doc.uri.toString());
    }),
    { dispose: () => markType?.dispose() }
  );
}

// ---- lasting marks on what was fixed ----------------------------------------

let markType: vscode.TextEditorDecorationType | undefined;

function fixMarkType(): vscode.TextEditorDecorationType {
  markType ??= vscode.window.createTextEditorDecorationType({
    dark: { borderColor: 'rgba(63, 185, 80, 0.85)', overviewRulerColor: 'rgba(63, 185, 80, 0.8)' },
    light: { borderColor: 'rgba(26, 127, 55, 0.85)', overviewRulerColor: 'rgba(26, 127, 55, 0.8)' },
    borderStyle: 'none none dotted none',
    borderWidth: '0 0 2px 0',
    overviewRulerLane: vscode.OverviewRulerLane.Center,
    rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
  });
  return markType;
}

/** Remove the "fixed here" marks of a document. */
export function clearFixMarks(doc: vscode.TextDocument): void {
  if (markType) {
    for (const editor of vscode.window.visibleTextEditors.filter((e) => e.document === doc)) {
      editor.setDecorations(markType, []);
    }
  }
}

/** Hover text on a fixed span: what it was, what kind of mistake, and why. */
function fixMarkHover(fix: Fix): vscode.MarkdownString {
  const info = categoryInfo(fix.category);
  const plain = (s: string) => escapeMarkdown(preview(s, Infinity));
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`$(check) **BKGA가 고침** · ${escapeMarkdown(info.label)}\n\n`);
  md.appendMarkdown(`~~${plain(fix.original)}~~ → **${plain(suggested(fix.text))}**\n\n`);
  md.appendMarkdown(plain(fix.help?.comment || info.what));
  return md;
}

// ---- fading highlight ------------------------------------------------------

const FADE_STEPS = [0.55, 0.42, 0.3, 0.18, 0.08];
const FADE_STEP_MS = 450;

function fadeTypes(): vscode.TextEditorDecorationType[] {
  const kind = vscode.window.activeColorTheme.kind;
  const highContrast =
    kind === vscode.ColorThemeKind.HighContrast || kind === vscode.ColorThemeKind.HighContrastLight;
  const light = kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
  // GitHub's success green reads well on dark backgrounds; a deeper one on light.
  const rgb = light ? '26, 127, 55' : '63, 185, 80';
  return FADE_STEPS.map((alpha, i) =>
    vscode.window.createTextEditorDecorationType(
      highContrast
        ? { border: `1px solid rgba(${rgb}, ${Math.max(alpha * 1.6, 0.3)})`, borderRadius: '2px' }
        : {
            backgroundColor: `rgba(${rgb}, ${alpha})`,
            borderRadius: '2px',
            overviewRulerColor: i === 0 ? `rgba(${rgb}, 0.9)` : undefined,
            overviewRulerLane: vscode.OverviewRulerLane.Full,
          }
    )
  );
}

function flash(editor: vscode.TextEditor, ranges: vscode.Range[]): void {
  const types = fadeTypes();
  types.forEach((type, i) => {
    setTimeout(() => {
      if (i > 0) {
        types[i - 1].dispose();
      }
      editor.setDecorations(type, ranges);
    }, i * FADE_STEP_MS);
  });
  setTimeout(() => types[types.length - 1].dispose(), types.length * FADE_STEP_MS + 600);
}

// ---- applying ----------------------------------------------------------------

/**
 * Apply the fixes (sorted, not overlapping) as one edit, then show them. False
 * if VS Code refused the edit. `took`: what the check took.
 */
export async function applyFixes(doc: vscode.TextDocument, fixes: readonly Fix[], took?: string): Promise<boolean> {
  const before = doc.getText();
  const edit = new vscode.WorkspaceEdit();
  for (const fix of fixes) {
    edit.replace(doc.uri, fix.range, fix.text);
  }
  if (!(await vscode.workspace.applyEdit(edit))) {
    notify('warning', '문서를 고치지 못했습니다. 읽기 전용 파일인지 확인해 주세요.');
    return false;
  }
  const fixedVersion = doc.version;

  const editor = vscode.window.visibleTextEditors.find((e) => e.document === doc);
  if (editor) {
    // A deletion has no text left to mark: mark the character after it.
    const changed = editedSpans(fixes).map((s) => rangeOf(doc, s.start, Math.max(s.end, s.start + 1)));
    flash(editor, changed);
    editor.setDecorations(
      fixMarkType(),
      changed.map((range, i) => ({ range, hoverMessage: fixMarkHover(fixes[i]) }))
    );
  }

  const beforeUri = snapshotUri(doc);
  snapshots.set(doc.uri.toString(), before);
  snapshotChanged.fire(beforeUri); // a diff still open from an earlier fix

  notify('info', [`${fixes.length}곳을 고쳤습니다 (${groupSummary(fixes)})`, took].filter(Boolean).join(' · '), {
    '바뀐 곳 보기': () =>
      vscode.commands.executeCommand(
        'vscode.diff',
        beforeUri,
        doc.uri,
        `${doc.uri.path.split('/').pop()}: 고치기 전 ↔ 후 (BKGA)`
      ),
    되돌리기: async () => {
      // Undo only our edit: if the user has typed since, leave it to Cmd/Ctrl+Z.
      if (doc.isClosed) {
        flashStatus('BKGA: 문서를 닫아서 되돌리지 못했습니다.');
      } else if (doc.version === fixedVersion) {
        const target = vscode.window.visibleTextEditors.find((e) => e.document === doc);
        await vscode.window.showTextDocument(doc, target?.viewColumn);
        await vscode.commands.executeCommand('undo');
      } else {
        flashStatus('BKGA: 고친 뒤에 편집한 내용이 있습니다. Cmd/Ctrl+Z로 되돌려 주세요.');
      }
    },
  });
  return true;
}
