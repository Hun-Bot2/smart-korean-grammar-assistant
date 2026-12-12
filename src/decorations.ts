import * as vscode from 'vscode';
import { CategoryGroup, categoryInfo, GROUP_COLOR_ID } from './core/categories';
import { DocIssue } from './diagnostics';

/**
 * The underline itself is VS Code's native diagnostic squiggle (theme-aware and
 * screen-reader accessible). Category colour goes to the overview ruler so the
 * whole document can be scanned at a glance; colour is never the only cue, since
 * the category label is always in the message and the hover.
 */
const GROUPS: CategoryGroup[] = ['spelling', 'spacing', 'vocabulary', 'other'];

const decorationTypes = new Map<CategoryGroup, vscode.TextEditorDecorationType>(
  GROUPS.map((group) => [
    group,
    vscode.window.createTextEditorDecorationType({
      overviewRulerColor: new vscode.ThemeColor(GROUP_COLOR_ID[group]),
      overviewRulerLane: vscode.OverviewRulerLane.Right,
    }),
  ])
);

export function applyDecorations(editor: vscode.TextEditor, issues: readonly DocIssue[]): void {
  const ranges = new Map<CategoryGroup, vscode.Range[]>(GROUPS.map((g) => [g, []]));
  for (const issue of issues) {
    ranges.get(categoryInfo(issue.category).group)!.push(issue.range);
  }
  for (const [group, type] of decorationTypes) {
    editor.setDecorations(type, ranges.get(group)!);
  }
}

export function clearDecorations(editor: vscode.TextEditor): void {
  for (const type of decorationTypes.values()) {
    editor.setDecorations(type, []);
  }
}

export function disposeDecorations(): void {
  for (const type of decorationTypes.values()) {
    type.dispose();
  }
}
