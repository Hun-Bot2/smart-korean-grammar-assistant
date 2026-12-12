import * as vscode from 'vscode';
import { CategoryGroup, categoryInfo, GROUP_COLOR_ID } from './core/categories';
import { DocIssue } from './diagnostics';

/**
 * Three redundant cues per issue, so colour is never the only one:
 * - the native diagnostic squiggle (severity, screen-reader accessible);
 * - a faint category tint behind the text (pre-attentive "what kind" at a glance);
 * - a category mark in the overview ruler (where in the document).
 * The category name is always spelled out in the hover and Problems view.
 */
const GROUPS: CategoryGroup[] = ['spelling', 'spacing', 'vocabulary', 'other'];

const rulerTypes = new Map<CategoryGroup, vscode.TextEditorDecorationType>(
  GROUPS.map((group) => [
    group,
    vscode.window.createTextEditorDecorationType({
      overviewRulerColor: new vscode.ThemeColor(GROUP_COLOR_ID[group]),
      overviewRulerLane: vscode.OverviewRulerLane.Right,
    }),
  ])
);

const tintTypes = new Map<CategoryGroup, vscode.TextEditorDecorationType>(
  GROUPS.map((group) => [
    group,
    vscode.window.createTextEditorDecorationType({
      backgroundColor: new vscode.ThemeColor(`${GROUP_COLOR_ID[group]}Background`),
      borderRadius: '2px',
    }),
  ])
);

export function applyDecorations(
  editor: vscode.TextEditor,
  issues: readonly DocIssue[],
  tint: boolean
): void {
  const ranges = new Map<CategoryGroup, vscode.Range[]>(GROUPS.map((g) => [g, []]));
  for (const issue of issues) {
    ranges.get(categoryInfo(issue.category).group)!.push(issue.range);
  }
  for (const group of GROUPS) {
    editor.setDecorations(rulerTypes.get(group)!, ranges.get(group)!);
    editor.setDecorations(tintTypes.get(group)!, tint ? ranges.get(group)! : []);
  }
}

export function clearDecorations(editor: vscode.TextEditor): void {
  for (const type of [...rulerTypes.values(), ...tintTypes.values(), hintType]) {
    editor.setDecorations(type, []);
  }
}

export function disposeDecorations(): void {
  for (const type of [...rulerTypes.values(), ...tintTypes.values(), hintType]) {
    type.dispose();
  }
}

/**
 * The suggestion written after the mistake on the cursor's line ("되요 → 돼요"),
 * so the fix is readable without hovering. Only the current line, to keep the
 * rest of the page quiet.
 */
const hintType = vscode.window.createTextEditorDecorationType({
  after: {
    // Green like the 'after' side of a diff: this is what the text becomes.
    color: new vscode.ThemeColor('bkga.inlineSuggestion'),
    fontStyle: 'italic',
    margin: '0 0 0 0.4em',
  },
});

export function applyInlineHints(
  editor: vscode.TextEditor,
  issues: readonly DocIssue[],
  enabled: boolean
): void {
  if (!enabled) {
    editor.setDecorations(hintType, []);
    return;
  }
  const lines = new Set(editor.selections.map((s) => s.active.line));
  const hints: vscode.DecorationOptions[] = [];
  for (const issue of issues) {
    const suggestion = issue.suggestions[0];
    if (suggestion === undefined || !lines.has(issue.range.end.line)) {
      continue;
    }
    const shown = suggestion.length > 30 ? `${suggestion.slice(0, 30)}…` : suggestion;
    hints.push({
      range: new vscode.Range(issue.range.end, issue.range.end),
      renderOptions: { after: { contentText: `→ ${shown.replace(/\s/g, ' ')}  · ${categoryInfo(issue.category).label}` } },
    });
  }
  editor.setDecorations(hintType, hints);
}
