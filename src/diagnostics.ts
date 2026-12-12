import * as vscode from 'vscode';
import { BareunError, correctError } from './bareunClient';
import { getConfig, getCustomDictionaryConfig, SeveritySetting } from './config';
import {
  DEFAULT_BAREUN_REVISION_ENDPOINT,
  LONG_SEND_CHARS,
  MAX_BATCH_CHARS,
  MAX_UNIT_CHARS,
  MIN_BATCH_CHARS,
  PARALLEL_REQUESTS,
} from './constants';
import { Batch, buildBatches, splitBatch, splitBatchIssues } from './core/batch';
import { runQueue } from './core/queue';
import { Issue } from './core/bareunResponse';
import { categoryInfo } from './core/categories';
import { validateEndpoint } from './core/endpoint';
import { shouldIgnoreSnippet } from './core/filters';
import { findKeyboardSlips } from './core/hanEng';
import { intersectsAny, Segmentation, segmentMarkdown, splitIntoUnits } from './core/markdown';
import { Credentials } from './credentials';
import { DOMAIN_NAME_PATTERN, stripPunctuation } from './customDictionaryMeta';
import { log } from './logger';
import { ResultStore } from './resultStore';

export type AnalysisStatus =
  | 'idle'
  | 'analyzing'
  | 'ok'
  | 'error'
  | 'disabled'
  | 'noKey'
  | 'tooLarge';

export interface DocIssue extends Issue {
  range: vscode.Range;
}

export interface DocState {
  status: AnalysisStatus;
  /** Document version the issues were computed for. */
  version: number;
  issues: DocIssue[];
  error?: BareunError | Error;
}

export const DIAGNOSTIC_SOURCE = 'BKGA';

const SUPPORTED_SCHEMES = new Set(['file', 'untitled']);

export class DiagnosticsManager implements vscode.Disposable {
  private readonly collection = vscode.languages.createDiagnosticCollection('bkga');
  private readonly issueByDiagnostic = new WeakMap<vscode.Diagnostic, DocIssue>();
  private readonly states = new Map<string, DocState>();
  private readonly inflight = new Map<string, AbortController>();
  /** Prefix (endpoint, dictionaries) of the last check per document, to record fixed text. */
  private readonly lastPrefix = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  private notifiedError: string | undefined;
  readonly onDidChangeState = this.emitter.event;

  /** Paragraph hash → Bareun's issues. A paragraph is sent once, until its text changes. */
  constructor(
    private readonly credentials: Credentials,
    private readonly cache: ResultStore
  ) {}

  dispose(): void {
    this.inflight.forEach((c) => c.abort());
    this.collection.dispose();
    this.emitter.dispose();
  }

  shouldAnalyze(doc: vscode.TextDocument): boolean {
    if (doc.languageId !== 'markdown' || !SUPPORTED_SCHEMES.has(doc.uri.scheme)) {
      return false;
    }
    if (doc.uri.scheme === 'untitled') {
      return true;
    }
    const { includePaths } = getConfig(doc.uri);
    if (includePaths.length === 0) {
      return true;
    }
    const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
    return includePaths.some((pattern) => {
      const glob = folder ? new vscode.RelativePattern(folder, pattern) : pattern;
      return vscode.languages.match({ pattern: glob, language: 'markdown' }, doc) > 0;
    });
  }

  getState(uri: vscode.Uri): DocState | undefined {
    return this.states.get(uri.toString());
  }

  getIssue(diagnostic: vscode.Diagnostic): DocIssue | undefined {
    return this.issueByDiagnostic.get(diagnostic);
  }

  getDiagnostics(uri: vscode.Uri): readonly vscode.Diagnostic[] {
    return this.collection.get(uri) ?? [];
  }

  clear(uri: vscode.Uri): void {
    const key = uri.toString();
    this.inflight.get(key)?.abort();
    this.inflight.delete(key);
    this.collection.delete(uri);
    if (this.states.delete(key)) {
      this.emitter.fire(uri);
    }
  }

  invalidateCache(): void {
    void this.cache.clear();
  }

  /**
   * After 전체 고치기 applied Bareun's own suggestions, the fixed paragraphs are
   * new text to the cache and would be sent again on the next run. Record them
   * as checked, with whatever issues were left, so the next run sends only
   * paragraphs the user actually wrote or changed.
   */
  rememberCurrent(doc: vscode.TextDocument): void {
    const key = doc.uri.toString();
    const state = this.getState(doc.uri);
    const prefix = this.lastPrefix.get(key);
    if (!state || !prefix || state.version !== doc.version) {
      return;
    }
    const text = doc.getText();
    const remote = state.issues.filter((i) => i.category !== 'KEYBOARD');
    for (const block of splitIntoUnits(text, segmentMarkdown(text), MAX_UNIT_CHARS)) {
      const hash = ResultStore.key(prefix, text.slice(block.start, block.end));
      if (this.cache.has(hash)) {
        continue;
      }
      const rel: Issue[] = remote
        .filter((i) => i.start >= block.start && i.end <= block.end)
        .map(({ range: _range, ...issue }) => ({
          ...issue,
          start: issue.start - block.start,
          end: issue.end - block.start,
        }));
      this.cache.set(hash, rel);
    }
  }

  private setState(uri: vscode.Uri, state: DocState): void {
    this.states.set(uri.toString(), state);
    this.emitter.fire(uri);
  }

  /**
   * Nothing is analysed while typing. Existing results follow the edit instead:
   * issues after a change move with it, issues the change touches are dropped.
   */
  followEdit(e: vscode.TextDocumentChangeEvent): void {
    const state = this.getState(e.document.uri);
    if (!state || state.issues.length === 0 || e.contentChanges.length === 0) {
      if (state) {
        state.version = e.document.version;
      }
      return;
    }
    const doc = e.document;
    const kept: DocIssue[] = [];
    for (const issue of state.issues) {
      let delta = 0;
      let touched = false;
      for (const c of e.contentChanges) {
        const cStart = c.rangeOffset;
        const cEnd = c.rangeOffset + c.rangeLength;
        const before = c.rangeLength === 0 ? cStart <= issue.start : cEnd <= issue.start;
        if (before) {
          delta += c.text.length - c.rangeLength;
        } else if (cStart < issue.end) {
          touched = true;
          break;
        }
      }
      if (touched) {
        continue;
      }
      const start = issue.start + delta;
      const end = issue.end + delta;
      kept.push({ ...issue, start, end, range: new vscode.Range(doc.positionAt(start), doc.positionAt(end)) });
    }
    const next: DocState = { ...state, version: doc.version, issues: kept };
    this.states.set(doc.uri.toString(), next);
    this.publish(doc, kept);
    this.emitter.fire(doc.uri);
  }

  /** Re-render diagnostics from the last result without calling the API. */
  refilter(doc: vscode.TextDocument): void {
    const state = this.getState(doc.uri);
    if (state && ['ok', 'noKey', 'idle'].includes(state.status) && state.version === doc.version) {
      this.publish(doc, state.issues);
    }
  }

  /**
   * Check the document. Only paragraphs without a stored result are sent, in
   * small requests that run in parallel; `progress` hears (done, total) requests.
   */
  async analyze(
    doc: vscode.TextDocument,
    progress?: (done: number, total: number) => void
  ): Promise<DocState | undefined> {
    const key = doc.uri.toString();
    const config = getConfig(doc.uri);
    const version = doc.version;

    if (!config.enabled || !this.shouldAnalyze(doc)) {
      this.collection.delete(doc.uri);
      this.setState(doc.uri, { status: 'disabled', version, issues: [] });
      return this.getState(doc.uri);
    }

    const apiKey = await this.credentials.getApiKey();
    if (!apiKey) {
      // Keyboard slips need no server: keep showing them without a key.
      const local = doc.getText().length <= config.maxDocumentLength ? this.localIssues(doc) : [];
      this.publish(doc, local);
      this.setState(doc.uri, { status: 'noKey', version, issues: local });
      return this.getState(doc.uri);
    }

    const endpoint = validateEndpoint(config.endpoint, DEFAULT_BAREUN_REVISION_ENDPOINT);
    if (!endpoint.ok) {
      const error = new Error(endpoint.reason);
      this.collection.delete(doc.uri);
      this.setState(doc.uri, { status: 'error', version, issues: [], error });
      this.notifyError('endpoint', endpoint.reason);
      return this.getState(doc.uri);
    }

    const text = doc.getText();
    if (text.length > config.maxDocumentLength) {
      this.collection.delete(doc.uri);
      this.setState(doc.uri, { status: 'tooLarge', version, issues: [] });
      return this.getState(doc.uri);
    }

    this.inflight.get(key)?.abort();
    const controller = new AbortController();
    this.inflight.set(key, controller);

    const previous = this.getState(doc.uri);
    this.setState(doc.uri, {
      status: 'analyzing',
      version: previous?.version ?? version,
      issues: previous?.issues ?? [],
    });

    const dict = getCustomDictionaryConfig();
    const dictNames =
      dict.enabled && DOMAIN_NAME_PATTERN.test(dict.domainName) ? [dict.domainName] : [];
    const cachePrefix = `${endpoint.url}\u0000${dictNames.join(',')}\u0000`;

    const segmentation = segmentMarkdown(text);
    const local = this.localIssues(doc, segmentation);
    // Pieces sent and remembered: paragraphs, long ones cut between sentences.
    const units = splitIntoUnits(text, segmentation, MAX_UNIT_CHARS);
    const blockTexts = units.map((b) => text.slice(b.start, b.end));
    const collect = (): DocIssue[] => {
      const out: DocIssue[] = [];
      units.forEach((block, i) => {
        for (const rel of blockIssues[i] ?? []) {
          const start = block.start + rel.start;
          const end = block.start + rel.end;
          if (intersectsAny(start, end, segmentation.excluded)) {
            continue;
          }
          out.push({
            ...rel,
            start,
            end,
            range: new vscode.Range(doc.positionAt(start), doc.positionAt(end)),
          });
        }
      });
      return out;
    };
    this.lastPrefix.set(key, cachePrefix);
    const blockKeys = blockTexts.map((t) => ResultStore.key(cachePrefix, t));
    const blockIssues: (Issue[] | undefined)[] = await Promise.all(
      blockKeys.map((k) => this.cache.get(k))
    );

    // What is on screen goes first, then what is nearest to it, so the part
    // the user is looking at is underlined first however long the document is.
    const visible = vscode.window.visibleTextEditors
      .filter((e) => e.document === doc)
      .flatMap((e) => e.visibleRanges)
      .map((r) => ({ start: doc.offsetAt(r.start), end: doc.offsetAt(r.end) }));
    const distance = (i: number) =>
      visible.length === 0
        ? 0
        : Math.min(
            ...visible.map((v) =>
              units[i].end < v.start ? v.start - units[i].end : units[i].start > v.end ? units[i].start - v.end : 0
            )
          );
    const missing = blockTexts
      .map((t, i) => ({ t, i, d: distance(i) }))
      .filter(({ i }) => blockIssues[i] === undefined)
      .sort((a, b) => a.d - b.d || a.i - b.i);

    const missingTexts = missing.map((m) => m.t);
    // Size requests so they all leave together: what is to be sent, spread over
    // a little fewer than PARALLEL_REQUESTS (greedy packing leaves some room in
    // each), within [MIN, MAX]. Then the check takes about as long
    // as one small request instead of several in a row.
    const toSend = missingTexts.reduce((n, t) => n + t.length, 0);
    const batchChars = Math.min(
      MAX_BATCH_CHARS,
      Math.max(MIN_BATCH_CHARS, Math.ceil(toSend / (PARALLEL_REQUESTS - 2)))
    );
    const batches = buildBatches(missingTexts, batchChars);
    let total = batches.length;
    let done = 0;
    let skipped = 0;
    const retried = new Set<Batch>();
    const sendStarted = Date.now();
    if (total > 0) {
      progress?.(0, total);
    }
    // A long send says so, shows how far it is, and can be stopped.
    let cancelled = false;
    let notify: ((done: number, total: number) => void) | undefined;
    const report = (d: number, t: number) => {
      progress?.(d, t);
      notify?.(d, t);
    };
    const send = () => runQueue(batches, PARALLEL_REQUESTS, async (batch, queue) => {
        const started = Date.now();
        try {
          const found = await correctError(endpoint.url, apiKey, batch.content, {
            customDictNames: dictNames,
            signal: controller.signal,
          });
          // Stored as each answer arrives: if a later request fails, a rerun
          // sends only what is left.
          for (const [missingIndex, issues] of splitBatchIssues(batch, found)) {
            const { i } = missing[missingIndex];
            this.cache.set(blockKeys[i], issues);
            blockIssues[i] = issues;
          }
          // Underline what has come back so far instead of waiting for the slowest piece.
          if (doc.version === version && !controller.signal.aborted) {
            this.publish(doc, [...collect(), ...local].sort((x, y) => x.start - y.start));
          }
        } catch (err) {
          if (!(err instanceof BareunError)) {
            throw err;
          }
          const slow = err.kind === 'timeout' || (err.kind === 'http' && (err.status ?? 0) >= 500);
          if (slow && batch.parts.length > 1) {
            // Too much at once for the server: try the two halves instead.
            log.warn(`Splitting a ${batch.content.length}-char request after ${Date.now() - started}ms`);
            for (const half of splitBatch(batch, missingTexts)) {
              queue.push(half);
            }
            total += 1;
            report(done, total);
            return;
          }
          if (slow) {
            // One paragraph Bareun could not answer in time: show the rest.
            skipped += batch.parts.length;
          } else if (err.kind === 'rateLimit' && !retried.has(batch)) {
            retried.add(batch);
            queue.setLimit(1);
            await new Promise((r) => setTimeout(r, 2000));
            queue.push(batch);
            return;
          } else {
            throw err;
          }
        }
        done += 1;
        report(done, total);
      });
    try {
      if (toSend >= LONG_SEND_CHARS && total > 1) {
        await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: 'BKGA: 바른AI 서버에서 검사 중', cancellable: true },
          async (p, token) => {
            token.onCancellationRequested(() => {
              cancelled = true;
              controller.abort();
            });
            let shown = 0;
            notify = (d, t) => {
              const pct = Math.round((d / t) * 100);
              p.report({
                increment: pct - shown,
                message: `${d}/${t} · 찾은 곳 ${collect().length} · 화면에 보이는 부분부터`,
              });
              shown = pct;
            };
            notify(0, total);
            await send();
          }
        );
      } else {
        await send();
      }
    } catch (err) {
      if (this.inflight.get(key) === controller) {
        this.inflight.delete(key);
      }
      if (cancelled) {
        // Stopped by the user: keep what came back (it is stored, so a rerun
        // sends only the rest).
        const partial = [...collect(), ...local].sort((x, y) => x.start - y.start);
        if (doc.version === version) {
          this.publish(doc, partial);
        }
        this.setState(doc.uri, { status: 'idle', version: doc.version, issues: doc.version === version ? partial : [] });
        vscode.window.setStatusBarMessage('BKGA: 검사를 취소했습니다. 받은 부분은 표시했고, 다시 실행하면 남은 부분만 보냅니다', 5000);
        return undefined;
      }
      if (err instanceof BareunError && err.kind === 'aborted') {
        return undefined;
      }
      const error = err instanceof Error ? err : new Error(String(err));
      log.error(`Analysis failed: ${error.message}`);
      this.setState(doc.uri, {
        status: 'error',
        version: previous?.version ?? version,
        issues: previous?.issues ?? [],
        error,
      });
      this.notifyError(err instanceof BareunError ? err.kind : 'unknown', error.message);
      return this.getState(doc.uri);
    }

    if (total > 0) {
      log.info(
        `Check: ${toSend} chars in ${total} requests (≤${batchChars} chars, ${PARALLEL_REQUESTS} at once), ` +
          `${blockTexts.length - missing.length}/${blockTexts.length} pieces from stored results, ${Date.now() - sendStarted}ms`
      );
    }
    if (this.inflight.get(key) === controller) {
      this.inflight.delete(key);
    }
    if (controller.signal.aborted || doc.isClosed) {
      // A newer analysis owns this document now.
      return undefined;
    }
    if (doc.version !== version) {
      // Edited while the request was out: the offsets no longer fit. Nothing is
      // sent again on its own; the user runs the command again.
      this.setState(doc.uri, { status: 'idle', version: doc.version, issues: this.getState(doc.uri)?.issues ?? [] });
      vscode.window.setStatusBarMessage('BKGA: 검사하는 동안 문서가 바뀌었습니다. 다시 실행해 주세요', 4000);
      return undefined;
    }

    const issues = collect();

    issues.push(...local);
    issues.sort((x, y) => x.start - y.start);

    this.notifiedError = undefined;
    if (skipped > 0) {
      const action = '로그 보기';
      void vscode.window
        .showWarningMessage(
          `BKGA: 문단 ${skipped}개는 바른AI 서버 응답이 늦어 이번에 검사하지 못했습니다. 나머지 결과는 표시했고, 다시 실행하면 그 문단만 보냅니다.`,
          action
        )
        .then((choice) => choice === action && log.show());
    }
    const state: DocState = { status: 'ok', version, issues };
    this.publish(doc, issues);
    this.setState(doc.uri, state);
    return state;
  }

  /** Issues found without Bareun (prose only: code, URLs and markup are skipped). */
  private localIssues(doc: vscode.TextDocument, segmentation?: Segmentation): DocIssue[] {
    const text = doc.getText();
    const seg = segmentation ?? segmentMarkdown(text);
    const issues: DocIssue[] = [];
    for (const block of seg.blocks) {
      for (const slip of findKeyboardSlips(text.slice(block.start, block.end))) {
        const start = block.start + slip.start;
        const end = block.start + slip.end;
        if (intersectsAny(start, end, seg.excluded)) {
          continue;
        }
        issues.push({
          start,
          end,
          original: slip.original,
          suggestions: [slip.hangul],
          category: 'KEYBOARD',
          help: {
            comment: `한/영 전환 없이 입력한 것 같습니다. 두벌식 자판으로는 '${slip.hangul}'입니다.`,
          },
          range: new vscode.Range(doc.positionAt(start), doc.positionAt(end)),
        });
      }
    }
    return issues;
  }

  private publish(doc: vscode.TextDocument, issues: readonly DocIssue[]): void {
    const config = getConfig(doc.uri);
    const ignore = new Set(config.ignoreWords.map(stripPunctuation).filter(Boolean));
    const diagnostics: vscode.Diagnostic[] = [];

    for (const issue of issues) {
      if (ignore.has(stripPunctuation(issue.original))) {
        continue;
      }
      if (
        issue.category !== 'KEYBOARD' && // Latin by definition: the English filter must not hide it
        shouldIgnoreSnippet(issue.original, issue.category, {
          ignoreEnglish: config.ignoreEnglish,
        })
      ) {
        continue;
      }
      const info = categoryInfo(issue.category);
      const diag = new vscode.Diagnostic(
        issue.range,
        diagnosticMessage(issue),
        severityFor(config.severity, info.group)
      );
      diag.source = DIAGNOSTIC_SOURCE;
      diag.code = info.label;
      this.issueByDiagnostic.set(diag, issue);
      diagnostics.push(diag);
    }
    this.collection.set(doc.uri, diagnostics);
  }

  private notifyError(kind: string, message: string): void {
    if (this.notifiedError === kind) {
      return;
    }
    this.notifiedError = kind;
    if (kind === 'auth') {
      const action = 'API 키 다시 설정';
      vscode.window
        .showErrorMessage(`BKGA: ${message} 키를 확인해 주세요.`, action)
        .then((choice) => {
          if (choice === action) {
            vscode.commands.executeCommand('bkga.setApiKey');
          }
        });
      return;
    }
    const action = '로그 보기';
    vscode.window.showWarningMessage(`BKGA: ${message}`, action).then((choice) => {
      if (choice === action) {
        log.show();
      }
    });
  }
}

/** The category label is not repeated here: VS Code shows it next to the message as BKGA(label). */
export function diagnosticMessage(issue: Issue): string {
  const flat = (s: string) => s.replace(/\s*\r?\n\s*/g, ' ');
  const head = `'${flat(issue.original)}' → '${flat(issue.suggestions[0] ?? '')}'`;
  // Bareun's own explanation when it gives one, otherwise what the category means.
  return `${head}\n${issue.help?.comment || categoryInfo(issue.category).what}`;
}

function severityFor(
  setting: SeveritySetting,
  group: ReturnType<typeof categoryInfo>['group']
): vscode.DiagnosticSeverity {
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
      return group === 'spelling'
        ? vscode.DiagnosticSeverity.Warning
        : vscode.DiagnosticSeverity.Information;
  }
}
