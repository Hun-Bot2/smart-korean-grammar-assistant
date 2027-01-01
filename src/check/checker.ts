import * as vscode from 'vscode';
import { Credentials } from '../bareun/credentials';
import { BkgaConfig, getConfig, RevisionOption } from '../config';
import { DEFAULT_BAREUN_REVISION_ENDPOINT, MAX_UNIT_CHARS } from '../constants';
import { BareunError, describeError } from '../core/bareunError';
import { Issue } from '../core/bareunResponse';
import { tracesIn } from '../core/dictionaryWords';
import { validateEndpoint } from '../core/endpoint';
import { editedSpans, spanAfterEdits } from '../core/followEdits';
import { findKeyboardSlips } from '../core/keyboardSlips';
import { countSentences, splitIntoUnits } from '../core/markdown';
import { count, seconds } from '../core/numbers';
import { findParticleSlips } from '../core/particles';
import { Plan } from '../core/plan';
import { maskText } from '../core/sensitive';
import { intersectsAny, mergeSpans, Span, subtract } from '../core/spans';
import { applyEdits, OffsetEdit } from '../core/textEdits';
import { CustomDictionaryService, DictionaryInUse } from '../dictionary/service';
import { log } from '../logger';
import { DocIssue, DocState, DocumentIssues, rangeOf } from './documentIssues';
import { IgnoredSentences } from './ignoredSentences';
import { ResultStore } from './resultStore';
import { Sender } from './sender';
import { kindOf, read, Source } from './source';

/** How a check ended: `stopped` by the user, or some sentences were `edited` meanwhile. */
export interface CheckResult {
  end: 'done' | 'stopped' | 'edited';
  state: DocState;
}

/** A sentence, or a few short ones, sent and remembered as one. The span is that in the document. */
interface Piece extends Span {
  /** Where it starts in the text of the source. */
  at: number;
  /** As it is sent: everything that is not prose masked. */
  text: string;
}

/** Stored results as one check sees them: for its server, its options and its dictionary. */
interface Memory {
  get(text: string): Issue[] | undefined;
  set(text: string, issues: readonly Issue[]): void;
}

/** What is known about a text without asking, and what is not. */
interface Look {
  /** Document version all of this fits. */
  version: number;
  source: Source;
  pieces: Piece[];
  found: DocIssue[];
  /** To be sent, each text once with every place it stands in. */
  missing: Piece[][];
}

/** A check under way, kept until nothing of it is on its way to Bareun any more. */
interface Run {
  controller: AbortController;
  /** A newer check took over, or the document was closed: nobody is waiting for it. */
  overtaken: boolean;
  landed: Promise<unknown>;
}

const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;
const REDRAW_EVERY_MS = 150;

/**
 * Checks a document when a command asks for it. Only pieces without a stored
 * result are sent, masked, in small requests side by side.
 */
export class Checker implements vscode.Disposable {
  private readonly runs = new Map<string, Run>();
  private readonly sender = new Sender();
  /** Per document, from its last finished check: what rememberFixed() needs. */
  private readonly lastCheck = new Map<string, { memory: Memory; open: Span[] }>();

  constructor(
    private readonly credentials: Credentials,
    private readonly results: ResultStore,
    private readonly documents: DocumentIssues,
    private readonly dictionary: CustomDictionaryService,
    private readonly ignored: IgnoredSentences
  ) {}

  dispose(): void {
    this.runs.forEach((run) => run.controller.abort());
  }

  /** What the user's plan allows, as far as Bareun has said. */
  get plan(): Pick<Plan, 'wordsLeft' | 'requestsPerSecond'> {
    return this.sender.plan;
  }

  forget(uri: vscode.Uri): void {
    const key = uri.toString();
    void this.stop(key);
    this.lastCheck.delete(key);
    this.documents.remove(uri);
  }

  /** Stops the checks of documents for which BKGA was turned off. */
  stopDisabled(): void {
    for (const doc of vscode.workspace.textDocuments) {
      if (!getConfig(doc.uri).enabled) {
        this.runs.get(doc.uri.toString())?.controller.abort();
      }
    }
  }

  /**
   * Stop the check of a document that is under way. What Bareun already has is
   * billed whether we listen or not, so its answers are waited for and stored.
   */
  private async stop(key: string): Promise<void> {
    const run = this.runs.get(key);
    if (run) {
      run.overtaken = true;
      run.controller.abort();
      await run.landed;
    }
  }

  private memoryFor(
    endpoint: string,
    options: readonly RevisionOption[],
    dictionary: DictionaryInUse | undefined
  ): Memory {
    // What an answer depends on besides the text: the options, and the dictionary,
    // but only where one of its words occurs. So a new word costs the sentences it is in.
    // The + keeps an option apart from a dictionary of that name, which cannot have one.
    const scope = (text: string) => {
      const words = tracesIn(text, dictionary?.traces ?? []);
      const about = words.length > 0 ? [dictionary!.name, dictionary!.synced, ...words] : [];
      return [endpoint, ...options.map((option) => `+${option}`), ...about].join('\u0000');
    };
    return {
      get: (text) => this.results.get(scope(text), text),
      set: (text, issues) => {
        // Right after a sync the answer may still be that of the old dictionary.
        if (tracesIn(text, dictionary?.unsettled ?? []).length === 0) {
          this.results.set(scope(text), text, issues);
        }
      },
    };
  }

  canCheck(doc: vscode.TextDocument): boolean {
    if (!kindOf(doc)) {
      return false;
    }
    const { includePaths } = getConfig(doc.uri);
    if (doc.uri.scheme === 'untitled' || includePaths.length === 0) {
      return true;
    }
    const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
    return includePaths.some((pattern) => {
      const glob = folder ? new vscode.RelativePattern(folder, pattern) : pattern;
      return vscode.languages.match({ pattern: glob }, doc) > 0;
    });
  }

  /**
   * What is to be looked up, and sent if nothing is known. An ignored sentence is
   * not in it, unless Bareun has already had it together with a short neighbour:
   * that answer still holds for the neighbour.
   */
  private piecesOf(source: Source, memory: Memory, config: BkgaConfig): Piece[] {
    const pieces = piecesOf(source, config);
    const ignored = this.ignored.among(source).map(({ at }) => at);
    return pieces.flatMap((piece) => {
      const span = { start: piece.at, end: piece.at + piece.text.length };
      return !intersectsAny(span.start, span.end, ignored) || memory.get(piece.text)
        ? [piece]
        : piecesOf({ ...source, seg: { ...source.seg, blocks: subtract(span, ignored) } }, config);
    });
  }

  /** Everything known about the text as it is now. Nothing is sent. */
  private lookUp(doc: vscode.TextDocument, memory: Memory, config: BkgaConfig): Look {
    const source = read(doc);
    const pieces = this.piecesOf(source, memory, config);
    const found = localIssues(doc, source);
    const missing = new Map<string, Piece[]>();
    for (const piece of pieces) {
      const known = memory.get(piece.text);
      if (known) {
        found.push(...placeIssues(doc, source, piece.at, known));
      } else {
        missing.set(piece.text, [...(missing.get(piece.text) ?? []), piece]);
      }
    }
    return { version: doc.version, source, pieces, found, missing: [...missing.values()] };
  }

  /**
   * Undefined if a newer check of the document took over. With `within`, only
   * sentences in that part of the document are sent.
   */
  async check(doc: vscode.TextDocument, within?: vscode.Range): Promise<CheckResult | undefined> {
    const done = (state: Parameters<DocumentIssues['set']>[1]): CheckResult => ({
      end: 'done',
      state: this.documents.set(doc, state),
    });
    const config = getConfig(doc.uri);
    if (!config.enabled || !this.canCheck(doc)) {
      return done({ status: 'disabled' });
    }
    if (doc.getText().length > config.maxDocumentLength) {
      return done({ status: 'tooLarge' });
    }
    const endpoint = validateEndpoint(config.endpoint, DEFAULT_BAREUN_REVISION_ENDPOINT);
    if (!endpoint.ok) {
      return done({ status: 'error', error: new BareunError(endpoint.reason, 'endpoint') });
    }
    const apiKey = await this.credentials.getApiKey();
    await this.results.ready;
    const key = doc.uri.toString();
    while (this.runs.has(key)) {
      await this.stop(key);
    }

    if (doc.isClosed) {
      return undefined; // while the key was looked up: nobody is waiting
    }
    // From here until the run is registered nothing is awaited: every offset
    // belongs to this version, and two checks cannot send the same text.
    const dictionary = this.dictionary.inUse();
    const memory = this.memoryFor(endpoint.url, config.options, dictionary);
    const { version, source, pieces, found, ...look } = this.lookUp(doc, memory, config);
    const area = within ? { start: doc.offsetAt(within.start), end: doc.offsetAt(within.end) } : undefined;
    const isWanted = (places: Piece[]) => !area || places.some((p) => intersectsAny(p.start, p.end, [area]));
    const wanted = look.missing.filter(isWanted);
    const rest = look.missing.filter((places) => !isWanted(places));
    if (!apiKey && wanted.length > 0) {
      return done({ status: 'noKey', issues: found, unanswered: sentencesIn(wanted.flat()) });
    }

    const missing = nearestFirst(wanted, visibleSpans(doc));
    const asked = missing.map(([piece]) => piece);
    const texts = asked.map((piece) => piece.text);
    let progress = 0;
    const run: Run = { controller: new AbortController(), overtaken: false, landed: Promise.resolve() };
    const draw = () => {
      if (doc.version === version && !run.overtaken) {
        this.documents.set(doc, { status: 'analyzing', issues: found, progress });
      }
    };
    if (texts.length > 0) {
      draw();
    }
    const redraw = throttle(draw, REDRAW_EVERY_MS);
    const started = Date.now();
    const sending = this.sender.send({
      endpoint: endpoint.url,
      apiKey: apiKey ?? '',
      dictionary: dictionary?.name,
      options: config.options,
      texts,
      controller: run.controller,
      onAnswer: (index, issues) => {
        // Stored as each answer arrives: if a later request fails, a rerun
        // sends only what is left.
        memory.set(texts[index], issues);
        if (!run.controller.signal.aborted) {
          found.push(...missing[index].flatMap((piece) => placeIssues(doc, source, piece.at, issues)));
        }
      },
      onProgress: (percent) => {
        progress = percent;
        redraw.call();
      },
    });
    this.runs.set(key, run);
    run.landed = sending.then(({ landed }) => landed).then(() => this.runs.delete(key));
    const { error, requests, words, ...outcome } = await sending;
    redraw.stop();
    const cost = { ms: Date.now() - started, words, wordsLeft: this.plan.wordsLeft };
    const end = !error
      ? '검사했습니다.'
      : error.kind === 'aborted'
        ? '검사를 멈췄습니다.'
        : `검사를 마치지 못했습니다 (${describeError(error)}).`;
    log.info(
      `${end} 전체 ${count(sentencesIn(pieces))}문장 · 새 문장 ${count(sentencesIn(asked))} · ` +
        `답 없음 ${count(sentencesIn(outcome.unanswered.map((i) => asked[i])))} · ` +
        `사용 ${count(words)}어절 · 요청 ${count(requests)}건 · ${seconds(cost.ms)}`
    );
    if (run.overtaken) {
      return undefined;
    }
    if (!getConfig(doc.uri).enabled) {
      return { ...done({ status: 'disabled' }), end: 'stopped' };
    }

    // Edited meanwhile: every sentence that is still as it was has its answer.
    const now = doc.version === version ? undefined : this.lookUp(doc, memory, config);
    const open = now?.missing ?? [...outcome.unanswered.map((i) => missing[i]), ...rest];
    const notAsked = new Set(rest.map(([piece]) => piece.text));
    const unanswered = sentencesIn(open.filter(([piece]) => !notAsked.has(piece.text)).flat());
    this.lastCheck.set(key, { memory, open: open.flat() });
    const known = { issues: now?.found ?? found, unanswered, notAsked: sentencesIn(open.flat()) - unanswered, cost };
    if (error?.kind === 'aborted') {
      return { ...done({ ...known, status: 'idle' }), end: 'stopped' };
    }
    if (now && !error && unanswered > 0) {
      return { ...done({ ...known, status: 'idle' }), end: 'edited' };
    }
    return done({ ...known, status: error ? 'error' : 'ok', error });
  }

  /**
   * After 전체 고치기 applied Bareun's own suggestions, the fixed pieces are new
   * text to the store and would be sent again on the next run. Record them as
   * checked, with whatever issues were left. Not recorded, so sent next time:
   * pieces Bareun never answered, Hangul restored from English keys, which
   * Bareun has not seen, and issues whose offsets composing Hangul has moved.
   */
  rememberFixed(doc: vscode.TextDocument, before: string, fixes: readonly (OffsetEdit & { category: string })[]): void {
    const last = this.lastCheck.get(doc.uri.toString());
    const state = this.documents.get(doc.uri);
    const text = doc.getText();
    if (!last || state?.version !== doc.version || text !== applyEdits(before, fixes)) {
      return;
    }
    const unseen = mergeSpans([
      ...editedSpans(fixes).filter((_, i) => fixes[i].category === 'KEYBOARD'),
      ...last.open.map((span) => spanAfterEdits(span, fixes)),
    ]);
    const left = state.issues.filter((i) => !i.local);
    for (const piece of this.piecesOf(read(doc), last.memory, getConfig(doc.uri))) {
      const inside = left.filter((i) => i.start <= piece.end && i.end >= piece.start);
      if (
        intersectsAny(piece.start, piece.end, unseen) ||
        inside.some((i) => i.start < piece.start || i.end > piece.end) ||
        (inside.length > 0 && piece.text.length !== piece.end - piece.start) ||
        last.memory.get(piece.text)
      ) {
        continue;
      }
      last.memory.set(
        piece.text,
        inside.map(({ range: _range, ...issue }) => ({
          ...issue,
          start: issue.start - piece.start,
          end: issue.end - piece.start,
        }))
      );
    }
  }
}

/** What is worth sending. Text without any Hangul is not, unless English is to be checked too. */
function piecesOf({ text, toOriginal, seg }: Source, config: BkgaConfig): Piece[] {
  const worthSending = config.ignoreEnglish ? HANGUL : /\p{L}/u;
  return splitIntoUnits(text, seg, MAX_UNIT_CHARS)
    .map((span) => ({
      at: span.start,
      start: toOriginal(span.start),
      end: toOriginal(span.end),
      text: maskText(text, span, seg.hidden),
    }))
    .filter((piece) => worthSending.test(piece.text));
}

const sentencesIn = (pieces: readonly Piece[]): number =>
  pieces.reduce((n, piece) => n + countSentences(piece.text), 0);

/** Issues in the part of the source that starts `at` as issues of the document, without those about masked text. */
function placeIssues(
  doc: vscode.TextDocument,
  { toOriginal, seg }: Source,
  at: number,
  issues: readonly Issue[]
): DocIssue[] {
  return issues
    .map((issue) => ({ ...issue, start: at + issue.start, end: at + issue.end }))
    .filter((issue) => {
      // `코드`를 → 을: a guess at how a word ends that Bareun was not shown.
      const guess =
        issue.suggestions[0][0] !== issue.original[0] && intersectsAny(issue.start - 1, issue.start, seg.hidden);
      return !guess && !intersectsAny(issue.start, issue.end, seg.hidden);
    })
    .map((issue) => ({ ...issue, start: toOriginal(issue.start), end: toOriginal(issue.end) }))
    .map((issue) => ({ ...issue, range: rangeOf(doc, issue.start, issue.end) }));
}

/** Issues found without Bareun: Korean typed in English keyboard mode, particles after English words. */
function localIssues(doc: vscode.TextDocument, source: Source): DocIssue[] {
  return source.seg.blocks.flatMap((block) => {
    const prose = maskText(source.text, block, source.seg.hidden);
    const keyboard = findKeyboardSlips(prose).map(
      ({ start, end, original, hangul }): Issue => ({
        start,
        end,
        original,
        suggestions: [hangul],
        category: 'KEYBOARD',
        help: { comment: `한/영 전환 없이 입력한 것 같습니다. 두벌식 자판으로는 '${hangul}'입니다.` },
      })
    );
    const particles = findParticleSlips(prose)
      .filter((slip) => !keyboard.some((k) => k.start < slip.end && slip.start < k.end))
      .map(
        ({ start, end, original, text: right, kind, comment }): Issue => ({
          start,
          end,
          original,
          suggestions: [right],
          category: kind === 'apart' ? 'SPACING' : 'GRAMMER',
          help: { comment, ruleArticle: kind === 'apart' ? '한글 맞춤법 제41항' : undefined },
        })
      );
    return placeIssues(doc, source, block.start, [...keyboard, ...particles]).map((issue) => ({
      ...issue,
      local: true as const,
    }));
  });
}

function visibleSpans(doc: vscode.TextDocument): Span[] {
  return vscode.window.visibleTextEditors
    .filter((e) => e.document === doc)
    .flatMap((e) => e.visibleRanges)
    .map((r) => ({ start: doc.offsetAt(r.start), end: doc.offsetAt(r.end) }));
}

/**
 * What is on screen goes first, then what is nearest to it, so the part the user
 * is looking at is underlined first however long the document is.
 */
function nearestFirst(groups: Piece[][], visible: readonly Span[]): Piece[][] {
  if (visible.length === 0) {
    return groups;
  }
  const distance = (p: Span) => Math.min(...visible.map((v) => Math.max(v.start - p.end, p.start - v.end, 0)));
  return groups
    .map((pieces) => ({ pieces, far: Math.min(...pieces.map(distance)) }))
    .sort((a, b) => a.far - b.far)
    .map((g) => g.pieces);
}

/** Run `fn` now, or once shortly after if it ran just before. */
function throttle(fn: () => void, everyMs: number): { call(): void; stop(): void } {
  let timer: NodeJS.Timeout | undefined;
  let last = 0;
  const run = () => {
    timer = undefined;
    last = Date.now();
    fn();
  };
  return {
    call: () => {
      timer ??= setTimeout(run, Math.max(0, last + everyMs - Date.now()));
    },
    stop: () => clearTimeout(timer),
  };
}
