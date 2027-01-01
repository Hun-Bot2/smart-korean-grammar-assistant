import * as vscode from 'vscode';
import { getConfig, ownWords, SeveritySetting } from '../config';
import { BareunError } from '../core/bareunError';
import { Issue } from '../core/bareunResponse';
import { categoryInfo, CategoryGroup } from '../core/categories';
import { stripPunctuation } from '../core/dictionaryWords';
import { soundSuggestions } from '../core/filters';
import { followSpan } from '../core/followEdits';
import { composeHangul } from '../core/hangul';
import { intersectsAny, Span } from '../core/spans';

export type CheckStatus = 'idle' | 'analyzing' | 'ok' | 'error' | 'disabled' | 'noKey' | 'tooLarge';

export interface DocIssue extends Issue {
  range: vscode.Range;
  /** Found on this computer, not by Bareun. */
  local?: true;
}

export interface DocState {
  status: CheckStatus;
  /** Document version the issues fit. */
  version: number;
  issues: readonly DocIssue[];
  /** What the user sees: issues left after ignored words, ignored sentences and filters, in document order. */
  shown: readonly DocIssue[];
  /** The sentences the user wants left alone. */
  ignored: readonly Span[];
  /** While it is being checked: percent of what was to be sent that is answered. */
  progress?: number;
  error?: BareunError;
  /** Sentences the last check was to cover, but did not. */
  unanswered?: number;
  /** Sentences outside the selection it was for. */
  notAsked?: number;
  cost?: Cost;
}

/** What the last check took. */
export interface Cost {
  ms: number;
  /** Words sent to Bareun. */
  words: number;
  /** What the plan has left after it, if Bareun has said. */
  wordsLeft?: number;
}

export const DIAGNOSTIC_SOURCE = 'BKGA';
const MAX_WORD = 40;

/** The issues of every open document, shown as VS Code diagnostics. */
export class DocumentIssues implements vscode.Disposable {
  private readonly collection = vscode.languages.createDiagnosticCollection('bkga');
  private readonly issueByDiagnostic = new WeakMap<vscode.Diagnostic, DocIssue>();
  private readonly states = new Map<string, DocState>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  /** `ignoredIn`: the ignored sentences in the current text of a document. */
  constructor(private readonly ignoredIn: (doc: vscode.TextDocument) => readonly Span[]) {}

  dispose(): void {
    this.collection.dispose();
    this.emitter.dispose();
  }

  get(uri: vscode.Uri): DocState | undefined {
    return this.states.get(uri.toString());
  }

  /** The issue behind one of our diagnostics. */
  issueOf(diagnostic: vscode.Diagnostic): DocIssue | undefined {
    return this.issueByDiagnostic.get(diagnostic);
  }

  issueAt(doc: vscode.TextDocument, position: vscode.Position): DocIssue | undefined {
    return this.get(doc.uri)?.shown.find((i) => i.range.contains(position));
  }

  /** Replace what is known about a document. `issues` must fit its current text. */
  set(
    doc: vscode.TextDocument,
    next: Omit<DocState, 'version' | 'issues' | 'shown' | 'ignored'> & { issues?: readonly DocIssue[] },
    ignored = next.status === 'disabled' || next.status === 'tooLarge' ? [] : this.ignoredIn(doc)
  ): DocState {
    const issues = [...(next.issues ?? [])].sort((a, b) => a.start - b.start);
    const shown = visibleIssues(doc, issues).filter((i) => !intersectsAny(i.start, i.end, ignored));
    const state: DocState = { ...next, version: doc.version, issues, shown, ignored };
    this.states.set(doc.uri.toString(), state);
    this.collection.set(doc.uri, toDiagnostics(doc, state.shown, this.issueByDiagnostic));
    this.emitter.fire(doc.uri);
    return state;
  }

  setStatus(doc: vscode.TextDocument, status: CheckStatus): void {
    this.set(doc, { status, issues: this.get(doc.uri)?.issues });
  }

  /** A setting changed: apply it to what is known, without a new check. */
  refresh(doc: vscode.TextDocument): void {
    const state = this.get(doc.uri);
    if (!state) {
      return;
    }
    if (!getConfig(doc.uri).enabled) {
      this.set(doc, { status: 'disabled' });
    } else if (state.status === 'disabled' || state.status === 'tooLarge') {
      this.set(doc, { status: 'idle' }); // what stopped the last check may be settled now
    } else {
      this.set(doc, state);
    }
  }

  remove(uri: vscode.Uri): void {
    this.collection.delete(uri);
    if (this.states.delete(uri.toString())) {
      this.emitter.fire(uri);
    }
  }

  /**
   * Nothing is checked while typing. Existing results follow the edit instead:
   * issues after a change move with it, issues the change touches are dropped. So
   * do ignored sentences: one that was edited is another sentence.
   */
  followEdit(e: vscode.TextDocumentChangeEvent): void {
    const doc = e.document;
    const state = this.get(doc.uri);
    if (!state) {
      return;
    }
    const changes = e.contentChanges.map((c) => ({
      start: c.rangeOffset,
      end: c.rangeOffset + c.rangeLength,
      length: c.text.length,
    }));
    let moved = false;
    const issues: DocIssue[] = [];
    for (const issue of state.issues) {
      const span = followSpan(issue, changes);
      if (span && changes.every((c) => c.end > issue.start)) {
        issues.push(issue); // everything happened after it
        continue;
      }
      moved = true;
      if (span) {
        issues.push({ ...issue, ...span, range: rangeOf(doc, span.start, span.end) });
      }
    }
    // Undo can bring an ignored sentence back.
    const ignored =
      e.reason === undefined || state.status === 'disabled' || state.status === 'tooLarge'
        ? state.ignored.flatMap((sentence) => followSpan(sentence, changes) ?? [])
        : this.ignoredIn(doc);
    if (moved || ignored.length !== state.ignored.length || ignored.some((s, i) => s.start !== state.ignored[i].start)) {
      this.set(doc, { ...state, issues }, ignored);
    } else {
      state.version = doc.version; // typing after the last issue: nothing to redraw
    }
  }
}

export function rangeOf(doc: vscode.TextDocument, start: number, end: number): vscode.Range {
  return new vscode.Range(doc.positionAt(start), doc.positionAt(end));
}

function visibleIssues(doc: vscode.TextDocument, issues: readonly DocIssue[]): DocIssue[] {
  const { ignoreWords, ignoreEnglish } = getConfig(doc.uri);
  const ignored = new Set(ignoreWords.map(stripPunctuation).filter(Boolean));
  const words = ownWords();
  const text = doc.getText();
  const local: DocIssue[] = [];
  const fromBareun: DocIssue[] = [];
  for (const issue of issues) {
    if (ignored.has(stripPunctuation(issue.original))) {
      continue;
    }
    if (issue.local) {
      local.push(issue);
      continue;
    }
    const around = {
      before: /\S*$/.exec(composeHangul(text.slice(Math.max(0, issue.start - MAX_WORD), issue.start)).text)![0],
      after: /^\S*/.exec(composeHangul(text.slice(issue.end, issue.end + MAX_WORD)).text)![0],
    };
    const suggestions = soundSuggestions(issue, around, ignoreEnglish, words);
    if (suggestions.length > 0) {
      fromBareun.push({ ...issue, suggestions });
    }
  }
  // Both can flag the same spot. The one that covers the other knows more of it.
  const covers = (a: Span, b: Span) => a.start <= b.start && b.end <= a.end;
  const rest = fromBareun.filter((b) => !local.some((l) => covers(l, b)));
  return [...rest, ...local.filter((l) => !rest.some((b) => b.start < l.end && l.start < b.end))].sort(
    (a, b) => a.start - b.start
  );
}

function toDiagnostics(
  doc: vscode.TextDocument,
  issues: readonly DocIssue[],
  issueByDiagnostic: WeakMap<vscode.Diagnostic, DocIssue>
): vscode.Diagnostic[] {
  const { severity } = getConfig(doc.uri);
  return issues.map((issue) => {
    const info = categoryInfo(issue.category);
    const diagnostic = new vscode.Diagnostic(issue.range, diagnosticMessage(issue), severityFor(severity, info.group));
    diagnostic.source = DIAGNOSTIC_SOURCE;
    diagnostic.code = info.label;
    issueByDiagnostic.set(diagnostic, issue);
    return diagnostic;
  });
}

/** The category label is not repeated here: VS Code shows it next to the message as BKGA(label). */
function diagnosticMessage(issue: Issue): string {
  const flat = (s: string) => s.replace(/\s*\r?\n\s*/g, ' ');
  const head = `'${flat(issue.original)}' → '${flat(issue.suggestions[0] ?? '')}'`;
  // Bareun's own explanation when it gives one, otherwise what the category means.
  return `${head}\n${issue.help?.comment || categoryInfo(issue.category).what}`;
}

function severityFor(setting: SeveritySetting, group: CategoryGroup): vscode.DiagnosticSeverity {
  switch (setting) {
    case 'error':
      return vscode.DiagnosticSeverity.Error;
    case 'warning':
      return vscode.DiagnosticSeverity.Warning;
    case 'information':
      return vscode.DiagnosticSeverity.Information;
    case 'hint':
      return vscode.DiagnosticSeverity.Hint;
    default:
      // Prose suggestions are not build errors: only clear spelling mistakes warn.
      return group === 'spelling' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
  }
}
