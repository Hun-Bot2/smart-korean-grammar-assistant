import * as vscode from 'vscode';
import { dictionaryCandidate, stripPunctuation } from './customDictionaryMeta';
import { DiagnosticsManager, DIAGNOSTIC_SOURCE, DocIssue } from './diagnostics';

/** Actions on the word under the cursor, so ignoring or adding a word needs no hover. */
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
