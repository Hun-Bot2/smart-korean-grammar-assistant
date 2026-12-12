import * as vscode from 'vscode';
import { dictionaryCandidate, stripPunctuation } from './customDictionaryMeta';
import { DiagnosticsManager, DIAGNOSTIC_SOURCE, DocIssue } from './diagnostics';

/**
 * Keyboard-first flow: nobody should need the mouse to reach a fix. Each
 * command acts on the issue under the cursor; with none there, it moves to the
 * next one, so pressing the same key walks through the document.
 */
export class CursorActions {
  constructor(private readonly manager: DiagnosticsManager) {}

  /** Visible issues (after ignore words and filters), in document order. */
  issues(doc: vscode.TextDocument): DocIssue[] {
    return this.manager
      .getDiagnostics(doc.uri)
      .filter((d) => d.source === DIAGNOSTIC_SOURCE)
      .map((d) => this.manager.getIssue(d))
      .filter((i): i is DocIssue => !!i)
      .sort((a, b) => a.start - b.start);
  }

  issueAt(editor: vscode.TextEditor): DocIssue | undefined {
    const pos = editor.selection.active;
    return this.issues(editor.document).find((i) => i.range.contains(pos));
  }

  /** Select the next (or previous) issue, wrapping around, and show its details. */
  async go(editor: vscode.TextEditor, direction: 1 | -1): Promise<DocIssue | undefined> {
    const all = this.issues(editor.document);
    if (all.length === 0) {
      vscode.window.setStatusBarMessage('$(check) BKGA: 남은 문제가 없습니다', 3000);
      return undefined;
    }
    const offset = editor.document.offsetAt(editor.selection.active);
    const target =
      direction === 1
        ? all.find((i) => i.start > offset) ?? all[0]
        : [...all].reverse().find((i) => i.end < offset) ?? all[all.length - 1];
    editor.selection = new vscode.Selection(target.range.start, target.range.end);
    editor.revealRange(target.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    await vscode.commands.executeCommand('editor.action.showHover');
    return target;
  }

  /** Apply the first suggestion under the cursor and move on; with none here, just move. */
  async fix(editor: vscode.TextEditor): Promise<void> {
    const issue = this.issueAt(editor);
    if (!issue) {
      await this.go(editor, 1);
      return;
    }
    const doc = editor.document;
    const replacement = issue.suggestions[0];
    if (replacement === undefined || doc.getText(issue.range) !== issue.original) {
      return;
    }
    const ok = await editor.edit((b) => b.replace(issue.range, replacement));
    if (!ok) {
      return;
    }
    // The edit invalidates the old ranges until re-analysis; step past it by offset.
    const after = issue.start + replacement.length;
    const next = this.issues(doc).find((i) => i.start >= issue.end);
    if (next) {
      const shift = replacement.length - (issue.end - issue.start);
      const pos = doc.positionAt(Math.max(after, next.start + shift));
      editor.selection = new vscode.Selection(pos, pos);
      editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }
  }

  async ignore(editor: vscode.TextEditor): Promise<void> {
    const issue = this.issueAt(editor);
    const word = issue ? stripPunctuation(issue.original.trim()) : '';
    if (!word || /\s/.test(word)) {
      vscode.window.setStatusBarMessage('BKGA: 커서를 밑줄 친 단어 위에 두세요', 3000);
      return;
    }
    await vscode.commands.executeCommand('bkga.ignoreWord', { word });
  }

  /** Selection, else Bareun's base form of the flagged noun, else the word under the cursor. */
  async addToDictionary(editor: vscode.TextEditor): Promise<void> {
    const doc = editor.document;
    let word = '';
    let suggestedDictKey: string | undefined;
    if (!editor.selection.isEmpty) {
      word = doc.getText(editor.selection);
    } else {
      const candidate = (() => {
        const issue = this.issueAt(editor);
        return issue && dictionaryCandidate(issue.lemma, issue.pos);
      })();
      if (candidate) {
        word = candidate.word;
        suggestedDictKey = candidate.dictKey;
      } else {
        const range = doc.getWordRangeAtPosition(editor.selection.active, /[\p{L}\p{N}_-]+/u);
        word = range ? doc.getText(range) : '';
      }
    }
    word = stripPunctuation(word.trim());
    if (!word) {
      vscode.window.setStatusBarMessage('BKGA: 사전에 넣을 단어 위에 커서를 두거나 선택하세요', 3000);
      return;
    }
    await vscode.commands.executeCommand('bkga.addWordToCustomDictionary', { word, suggestedDictKey });
  }
}
