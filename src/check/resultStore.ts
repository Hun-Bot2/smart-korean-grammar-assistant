import * as vscode from 'vscode';
import { describeError } from '../core/bareunError';
import { Issue } from '../core/bareunResponse';
import { LruCache } from '../core/lru';
import { openIssues, parseResultsFile, resultId, ResultsFile, sealIssues } from '../core/sealedResults';
import { log } from '../logger';

/** Sentences: some 500 documents of the usual length, about 5 MB on disk. */
const CAPACITY = 50_000;
const FILE = 'results-v2.json';
/** Up to v1.1.2 results were stored readable. */
const OLD_FILE = 'results-v1.json';
const SAVE_DELAY_MS = 2000;

interface Entry {
  sealed: string;
  /** When this window learned it, to tell it from a later "clear" in another window. */
  at: number;
}

/**
 * Bareun's answer per piece of text, so a piece is sent once and never again
 * until it changes. Entries are sealed with the text itself (sealedResults.ts).
 * With bkga.rememberResults they are also kept in VS Code's extension storage
 * on this computer, so a restart does not re-send unchanged text.
 *
 * `scope`: what else the answer depends on (endpoint, options, dictionary, its words in the text).
 */
export class ResultStore implements vscode.Disposable {
  private readonly entries = new LruCache<string, Entry>(CAPACITY);
  private saveTimer: NodeJS.Timeout | undefined;
  /** Disk work, one step at a time. */
  private disk: Promise<void>;
  /** Resolves when the saved results are loaded. */
  readonly ready: Promise<void>;

  constructor(
    private readonly dir: vscode.Uri,
    private readonly persist: () => boolean
  ) {
    this.ready = this.disk = this.load();
  }

  dispose(): void {
    clearTimeout(this.saveTimer);
  }

  get(scope: string, text: string): Issue[] | undefined {
    const entry = this.entries.get(resultId(scope, text));
    return entry && openIssues(scope, text, entry.sealed);
  }

  set(scope: string, text: string, issues: readonly Issue[]): void {
    this.entries.set(resultId(scope, text), { sealed: sealIssues(scope, text, issues), at: Date.now() });
    if (this.persist()) {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.save(), SAVE_DELAY_MS);
    }
  }

  /** Forget everything, here and (by the time stamp in the file) in other windows. */
  clear(): Promise<void> {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    this.entries.clear();
    const clearedAt = Date.now();
    return this.enqueue(() => (this.persist() ? this.write({ clearedAt, entries: [] }) : this.remove(FILE)));
  }

  /** bkga.rememberResults changed: off removes what is on disk. */
  persistChanged(): Promise<void> {
    if (this.persist()) {
      return this.save();
    }
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    return this.enqueue(() => this.remove(FILE));
  }

  /** Write what is still waiting to be saved. */
  flush(): Promise<void> {
    return this.saveTimer ? this.save() : this.disk;
  }

  private save(): Promise<void> {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    return this.enqueue(async () => {
      if (!this.persist()) {
        return;
      }
      // Other windows save to the same file: add to it, and obey their "clear".
      const saved = await this.read(FILE);
      const { clearedAt, entries } = parseResultsFile(saved ?? '');
      const mine = this.entries.entries().filter(([, e]) => e.at >= clearedAt);
      if (mine.length < this.entries.size) {
        this.entries.clear();
        mine.forEach(([id, e]) => this.entries.set(id, e));
      }
      const all = new Map(entries);
      for (const [id, e] of mine) {
        all.delete(id); // newest last
        all.set(id, e.sealed);
      }
      await this.write({ clearedAt, entries: [...all].slice(-CAPACITY) });
    });
  }

  private enqueue(step: () => Promise<void>): Promise<void> {
    this.disk = this.disk.then(step).catch((err) => log.warn(`검사 결과 파일을 쓰지 못했습니다: ${describeError(err)}`));
    return this.disk;
  }

  private async load(): Promise<void> {
    await this.remove(OLD_FILE);
    if (!this.persist()) {
      return this.remove(FILE);
    }
    const at = Date.now();
    for (const [id, sealed] of parseResultsFile((await this.read(FILE)) ?? '').entries) {
      this.entries.set(id, { sealed, at });
    }
  }

  private async read(name: string): Promise<string | undefined> {
    try {
      return Buffer.from(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(this.dir, name))).toString('utf8');
    } catch {
      return undefined; // not there
    }
  }

  private async write(content: ResultsFile): Promise<void> {
    await vscode.workspace.fs.createDirectory(this.dir);
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(this.dir, FILE), Buffer.from(JSON.stringify(content), 'utf8'));
  }

  private async remove(name: string): Promise<void> {
    try {
      await vscode.workspace.fs.delete(vscode.Uri.joinPath(this.dir, name));
    } catch {
      // not there
    }
  }
}
