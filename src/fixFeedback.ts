import * as vscode from 'vscode';
import { CategoryGroup, categoryInfo } from './core/categories';
import { escapeMarkdown } from './core/escape';
import { DocIssue } from './diagnostics';

/**
 * What happens right after 전체 고치기, so the user sees the result instead of
 * reading about it:
 * 1. every changed span lights up green and fades out (where it changed);
 * 2. a one-line summary with the count per category and the time taken
 *    (what and how fast), with 바뀐 곳 보기 (before/after diff) and 되돌리기;
 * 3. after the fade, each changed span keeps a quiet dotted green underline and
 *    a scrollbar mark; hovering it says what it was and why it changed. The
 *    marks go away on the next check or fix, or on undo.
 */

const SCHEME = 'bkga-before';
const snapshots = new Map<string, string>();

export function registerFixFeedback(): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, {
      provideTextDocumentContent: (uri) => snapshots.get(uri.query) ?? '',
    }),
    // After undo/redo the marks would sit on text that is no longer the fix.
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.reason !== undefined) {
        clearFixMarks(e.document);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => clearFixMarks(doc)),
    { dispose: () => markType?.dispose() }
  );
}

// ---- lasting marks on what was fixed ----------------------------------------

let markType: vscode.TextEditorDecorationType | undefined;
const marked = new Set<string>();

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

/** Remove the "fixed here" marks, for one document or all. */
export function clearFixMarks(doc?: vscode.TextDocument): void {
  if (!markType || marked.size === 0) {
    return;
  }
  for (const editor of vscode.window.visibleTextEditors) {
    if (!doc || editor.document === doc) {
      editor.setDecorations(markType, []);
    }
  }
  if (doc) {
    marked.delete(doc.uri.toString());
  } else {
    marked.clear();
  }
}

/** Hover text on a fixed span: what it was, what kind of mistake, and why. */
export function fixMarkHover(issue: { original: string; suggestions: string[]; category: string; help?: { comment?: string } }): vscode.MarkdownString {
  const info = categoryInfo(issue.category);
  const plain = (s: string) => escapeMarkdown(s.replace(/\s*\r?\n\s*/g, ' '));
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`$(check) **BKGA가 고침** · ${escapeMarkdown(info.label)}\n\n`);
  md.appendMarkdown(`~~${plain(issue.original)}~~ → **${plain(issue.suggestions[0] ?? '')}**\n\n`);
  md.appendMarkdown(plain(issue.help?.comment || info.what));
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

// ---- summary ----------------------------------------------------------------

const GROUP_LABEL: Record<CategoryGroup, string> = {
  spelling: '맞춤법',
  spacing: '띄어쓰기',
  vocabulary: '어휘',
  other: '기타',
};

export function groupCounts(issues: readonly { category: string }[]): string {
  const counts = new Map<CategoryGroup, number>();
  for (const issue of issues) {
    const g = categoryInfo(issue.category).group;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return (Object.keys(GROUP_LABEL) as CategoryGroup[])
    .filter((g) => counts.has(g))
    .map((g) => `${GROUP_LABEL[g]} ${counts.get(g)}`)
    .join(' · ');
}

/** Progress text for a check: "3/7" requests answered, once there is more than one. */
export function checkProgress(p: vscode.Progress<{ message?: string }>): (done: number, total: number) => void {
  return (done, total) => {
    if (total > 1) {
      p.report({ message: `${done}/${total}` });
    }
  };
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}초`;
}

/** Apply every fix as one edit, then show it. `checkMs` is the time the check took. */
export async function applyFixes(
  doc: vscode.TextDocument,
  issues: readonly DocIssue[],
  checkMs: number
): Promise<boolean> {
  const before = doc.getText();
  const sorted = [...issues].sort((a, b) => a.start - b.start);
  const edit = new vscode.WorkspaceEdit();
  for (const issue of sorted) {
    edit.replace(doc.uri, issue.range, issue.suggestions[0]);
  }
  if (!(await vscode.workspace.applyEdit(edit))) {
    return false;
  }
  const applied = doc.version;
  const elapsed = checkMs;

  // Where each replacement ended up after the edit.
  let delta = 0;
  const changed: vscode.Range[] = [];
  for (const issue of sorted) {
    const start = issue.start + delta;
    const text = issue.suggestions[0];
    const end = start + Math.max(text.length, 1);
    changed.push(new vscode.Range(doc.positionAt(start), doc.positionAt(Math.min(end, doc.getText().length))));
    delta += text.length - (issue.end - issue.start);
  }
  const editor = vscode.window.visibleTextEditors.find((e) => e.document === doc);
  if (editor) {
    flash(editor, changed);
    editor.setDecorations(
      fixMarkType(),
      changed.map((range, i) => ({ range, hoverMessage: fixMarkHover(sorted[i]) }))
    );
    marked.add(doc.uri.toString());
  }

  const key = doc.uri.toString();
  snapshots.set(key, before);
  const beforeUri = vscode.Uri.from({ scheme: SCHEME, path: doc.uri.path, query: key });

  const show = '바뀐 곳 보기';
  const undo = '되돌리기';
  const summary = `$(check) ${sorted.length}곳 고침 · ${groupCounts(sorted)} · ${seconds(elapsed)}`;
  vscode.window.setStatusBarMessage(summary, 6000);
  // Not awaited: the command finishes now; the notice only offers next steps.
  void vscode.window
    .showInformationMessage(
      `BKGA ✓ ${sorted.length}곳을 고쳤습니다 (${groupCounts(sorted)}) — ${seconds(elapsed)}`,
      show,
      undo
    )
    .then(async (choice) => {
      if (choice === show) {
        const name = doc.uri.path.split('/').pop() ?? '';
        await vscode.commands.executeCommand('vscode.diff', beforeUri, doc.uri, `${name}: 고치기 전 ↔ 후 (BKGA)`);
      } else if (choice === undo) {
        // Undo only our edit: if the user has typed since, leave it to Cmd/Ctrl+Z.
        const target = vscode.window.visibleTextEditors.find((e) => e.document === doc);
        if (target && doc.version === applied) {
          await vscode.window.showTextDocument(doc, target.viewColumn);
          await vscode.commands.executeCommand('undo');
        } else {
          vscode.window.setStatusBarMessage('BKGA: 그 뒤에 편집한 내용이 있어 Cmd/Ctrl+Z로 되돌려 주세요', 4000);
        }
      }
    });
  return true;
}
