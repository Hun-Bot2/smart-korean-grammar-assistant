import * as vscode from 'vscode';
import { DocumentIssues } from '../check/documentIssues';
import { dictionaryCandidate, stripPunctuation } from '../core/dictionaryWords';
import { flashStatus } from '../notify';

/** Actions on the word under the cursor, so ignoring or adding a word needs no hover. */

export async function ignoreAtCursor(documents: DocumentIssues, editor: vscode.TextEditor): Promise<void> {
  const issue = documents.issueAt(editor.document, editor.selection.active);
  const word = issue ? stripPunctuation(issue.original) : '';
  if (!word || /\s/.test(word)) {
    flashStatus('BKGA: 밑줄이 있는 단어에 커서를 두고 실행해 주세요.');
    return;
  }
  await vscode.commands.executeCommand('bkga.ignoreWord', { word });
}

/** The selection, else Bareun's base form of the flagged noun, else the word under the cursor. */
export async function addWordAtCursor(documents: DocumentIssues, editor: vscode.TextEditor): Promise<void> {
  const { document: doc, selection } = editor;
  const issue = documents.issueAt(doc, selection.active);
  const candidate = selection.isEmpty && issue ? dictionaryCandidate(issue.lemma, issue.pos) : undefined;
  const range = selection.isEmpty ? doc.getWordRangeAtPosition(selection.active, /[\p{L}\p{N}_-]+/u) : selection;
  const word = candidate?.word ?? stripPunctuation(range ? doc.getText(range) : '');
  if (!word) {
    flashStatus('BKGA: 사전에 넣을 단어에 커서를 두거나 단어를 선택해 주세요.');
    return;
  }
  await vscode.commands.executeCommand('bkga.addWordToCustomDictionary', {
    word,
    suggestedDictKey: candidate?.dictKey,
  });
}
