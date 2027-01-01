import * as vscode from 'vscode';
import { sentenceSpans } from '../core/markdown';
import { sentenceId } from '../core/sealedResults';
import { Span } from '../core/spans';
import { kindOf, read, Source } from './source';

/** A sentence of a document. The span is that in the document. */
export interface Sentence extends Span {
  /** Where it stands in the text of the source. */
  at: Span;
  text: string;
  id: string;
}

const STORED = 'bkga.ignoredSentences';
const CAPACITY = 10_000;

/**
 * Sentences the user wants left as they are: not sent, and without underlines.
 * Kept as fingerprints, so nobody can read them out of VS Code's storage. That
 * also means an edit ends it: the sentence is another one then.
 */
export class IgnoredSentences implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private stored: unknown;
  private known: ReadonlySet<string> = new Set();
  private readonly cache = new WeakMap<vscode.TextDocument, { version: number; ids: unknown; found: Sentence[] }>();

  constructor(private readonly memory: vscode.Memento) {}

  dispose(): void {
    this.changed.dispose();
  }

  /** In all documents together. */
  get size(): number {
    return this.ids.size;
  }

  among(source: Source): Sentence[] {
    const { ids } = this;
    return ids.size === 0 ? [] : sentencesOf(source).filter(({ id }) => ids.has(id));
  }

  in(doc: vscode.TextDocument): readonly Sentence[] {
    const { ids } = this;
    if (ids.size === 0 || !kindOf(doc)) {
      return [];
    }
    let known = this.cache.get(doc);
    if (known?.version !== doc.version || known.ids !== ids) {
      known = { version: doc.version, ids, found: this.among(read(doc)) };
      this.cache.set(doc, known);
    }
    return known.found;
  }

  add(sentences: readonly Sentence[]): Promise<void> {
    return this.save((ids) => sentences.forEach(({ id }) => ids.add(id)));
  }

  remove(sentences: readonly Sentence[]): Promise<void> {
    return this.save((ids) => sentences.forEach(({ id }) => ids.delete(id)));
  }

  clear(): Promise<void> {
    return this.save((ids) => ids.clear());
  }

  private async save(change: (ids: Set<string>) => void): Promise<void> {
    const ids = new Set(this.ids);
    change(ids);
    await this.memory.update(STORED, [...ids].slice(-CAPACITY));
    this.changed.fire();
  }

  /** Looked up every time: what another window ignores must not be sent from this one. */
  private get ids(): ReadonlySet<string> {
    const stored = this.memory.get<unknown>(STORED);
    if (stored !== this.stored) {
      this.stored = stored;
      this.known = new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
    }
    return this.known;
  }
}

/** Every sentence of the prose in a document. */
export function sentencesOf({ text, toOriginal, seg }: Source): Sentence[] {
  return sentenceSpans(text, seg).map((at) => {
    const sentence = text.slice(at.start, at.end);
    return { at, start: toOriginal(at.start), end: toOriginal(at.end), text: sentence, id: sentenceId(sentence) };
  });
}
