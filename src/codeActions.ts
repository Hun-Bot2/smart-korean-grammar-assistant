import * as vscode from 'vscode';
import { dictionaryCandidate, stripPunctuation } from './customDictionaryMeta';
import { DIAGNOSTIC_SOURCE, DiagnosticsManager } from './diagnostics';

const MAX_REPLACEMENTS = 3;

export class BkgaCodeActionProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  constructor(private readonly diagnostics: DiagnosticsManager) {}

  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    let sawOurs = false;

    for (const diag of context.diagnostics) {
      if (diag.source !== DIAGNOSTIC_SOURCE) {
        continue;
      }
      const issue = this.diagnostics.getIssue(diag);
      if (!issue) {
        continue;
      }
      sawOurs = true;

      issue.suggestions.slice(0, MAX_REPLACEMENTS).forEach((suggestion, index) => {
        const fix = new vscode.CodeAction(
          `'${preview(issue.original)}' → '${preview(suggestion)}'(으)로 수정`,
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
      const same = (this.diagnostics.getState(document.uri)?.issues ?? []).filter(
        (other) => other.original === issue.original && other.suggestions[0] === first
      );
      if (first !== undefined && same.length > 1) {
        const every = new vscode.CodeAction(
          `'${preview(issue.original)}' → '${preview(first)}' 같은 오류 ${same.length}곳 모두 수정`,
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
        const ignore = new vscode.CodeAction(`'${preview(word)}' 무시하기`, vscode.CodeActionKind.QuickFix);
        ignore.command = { command: 'bkga.ignoreWord', title: '무시', arguments: [{ word }] };
        ignore.diagnostics = [diag];
        actions.push(ignore);
      }

      const candidate = dictionaryCandidate(issue.lemma, issue.pos);
      if (candidate) {
        const dictWord = candidate.word;
        const add = new vscode.CodeAction(
          `'${preview(dictWord)}'을(를) 사용자 사전에 추가…`,
          vscode.CodeActionKind.QuickFix
        );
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
      const all = new vscode.CodeAction('BKGA: 문서 전체 한 번에 고치기', vscode.CodeActionKind.QuickFix);
      all.command = { command: 'bkga.fixAll', title: '문서 전체 고치기' };
      const review = new vscode.CodeAction('BKGA: 문서 전체 목록으로 검토 후 고치기…', vscode.CodeActionKind.QuickFix);
      review.command = { command: 'bkga.fixDocument', title: '모든 제안 검토' };
      actions.push(all, review);
    }
    return actions;
  }
}

function preview(text: string): string {
  const flat = text.replace(/\s*\r?\n\s*/g, ' ');
  return flat.length > 30 ? `${flat.slice(0, 29)}…` : flat;
}
