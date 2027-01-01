import * as vscode from 'vscode';
import { DocumentIssues } from '../check/documentIssues';
import { dictionaryCandidate, stripPunctuation } from '../core/dictionaryWords';
import { nonOverlapping } from '../core/textEdits';
import { preview, suggested } from './labels';

const MAX_REPLACEMENTS = 3;

export class BkgaCodeActionProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  constructor(private readonly documents: DocumentIssues) {}

  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    let sawOurs = false;

    for (const diag of context.diagnostics) {
      const issue = this.documents.issueOf(diag);
      if (!issue) {
        continue; // from another extension
      }
      sawOurs = true;

      issue.suggestions.slice(0, MAX_REPLACEMENTS).forEach((suggestion, index) => {
        const fix = new vscode.CodeAction(
          `고치기: '${preview(issue.original)}' → '${preview(suggested(suggestion))}'`,
          vscode.CodeActionKind.QuickFix
        );
        fix.edit = new vscode.WorkspaceEdit();
        fix.edit.replace(document.uri, diag.range, suggestion);
        fix.diagnostics = [diag];
        fix.isPreferred = index === 0;
        actions.push(fix);
      });

      // The same mistake elsewhere in the document: fix every copy at once.
      const first = issue.suggestions[0];
      const same = nonOverlapping(
        (this.documents.get(document.uri)?.shown ?? [])
          .filter((other) => other.original === issue.original && other.suggestions[0] === first)
          .map((other) => ({ ...other, text: first }))
      );
      if (first !== undefined && same.length > 1) {
        const every = new vscode.CodeAction(
          `같은 오류 ${same.length}곳 모두 고치기: '${preview(issue.original)}' → '${preview(suggested(first))}'`,
          vscode.CodeActionKind.QuickFix
        );
        every.edit = new vscode.WorkspaceEdit();
        for (const other of same) {
          every.edit.replace(document.uri, other.range, first);
        }
        every.diagnostics = [diag];
        actions.push(every);
      }

      const word = stripPunctuation(issue.original);
      if (word && !/\s/.test(word)) {
        const ignore = new vscode.CodeAction(`무시하기: '${preview(word)}'`, vscode.CodeActionKind.QuickFix);
        ignore.command = { command: 'bkga.ignoreWord', title: '무시', arguments: [{ word }] };
        ignore.diagnostics = [diag];
        actions.push(ignore);
      }

      const candidate = dictionaryCandidate(issue.lemma, issue.pos);
      if (candidate) {
        const dictWord = candidate.word;
        const add = new vscode.CodeAction(`사용자 사전에 추가: '${preview(dictWord)}'…`, vscode.CodeActionKind.QuickFix);
        add.command = {
          command: 'bkga.addWordToCustomDictionary',
          title: '사용자 사전에 추가',
          arguments: [{ word: dictWord, suggestedDictKey: candidate.dictKey }],
        };
        add.diagnostics = [diag];
        actions.push(add);
      }
    }

    if (sawOurs) {
      const all = new vscode.CodeAction('BKGA: 전체 고치기', vscode.CodeActionKind.QuickFix);
      all.command = { command: 'bkga.fixAll', title: '전체 고치기' };
      const review = new vscode.CodeAction('BKGA: 목록으로 검토 후 고치기…', vscode.CodeActionKind.QuickFix);
      review.command = { command: 'bkga.fixDocument', title: '목록으로 검토 후 고치기' };
      actions.push(all, review);
    }
    return actions;
  }
}
