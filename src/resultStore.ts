import { createHash } from 'crypto';
import * as vscode from 'vscode';
import { Issue } from './core/bareunResponse';
import { LruCache } from './core/lru';
import { log } from './logger';

const CAPACITY = 3000;
const FILE = 'results-v1.json';
const SAVE_DELAY_MS = 2000;

/**
 * Bareun's answer per paragraph, so a paragraph is sent once and never again
 * until its text changes.
 *
 * Keys are SHA-256 hashes of (endpoint, dictionaries, paragraph text): the
 * paragraph itself is never used as a key. With bkga.rememberResults the
 * results are also kept in VS Code's extension storage on this computer, so a
 * restart does not re-send unchanged paragraphs.
 */
export class ResultStore implements vscode.Disposable {
  private readonly cache = new LruCache<string, Issue[]>(CAPACITY);
  private saveTimer: NodeJS.Timeout | undefined;
  private loaded: Promise<void>;

  constructor(
    private readonly storageDir: vscode.Uri | undefined,
    private readonly persist: () => boolean
  ) {
    this.loaded = this.load();
  }

  static key(prefix: string, text: string): string {
    return createHash('sha256').update(prefix).update('\u0000').update(text).digest('hex');
  }

  async get(key: string): Promise<Issue[] | undefined> {
    await this.loaded;
    return this.cache.get(key);
  }

  has(key: string): boolean {
    return this.cache.get(key) !== undefined;
  }

  set(key: string, issues: Issue[]): void {
    this.cache.set(key, issues);
    this.scheduleSave();
  }

  async clear(): Promise<void> {
    this.cache.clear();
    clearTimeout(this.saveTimer);
    if (this.file) {
      try {
        await vscode.workspace.fs.delete(this.file);
      } catch {
        // nothing saved yet
      }
    }
  }

  private get file(): vscode.Uri | undefined {
    return this.storageDir && vscode.Uri.joinPath(this.storageDir, FILE);
  }

  private async load(): Promise<void> {
    if (!this.file || !this.persist()) {
      return;
    }
    try {
      const raw = await vscode.workspace.fs.readFile(this.file);
      const entries = JSON.parse(Buffer.from(raw).toString('utf8')) as [string, Issue[]][];
      if (Array.isArray(entries)) {
        for (const [k, v] of entries) {
          if (typeof k === 'string' && /^[0-9a-f]{64}$/.test(k) && Array.isArray(v)) {
            this.cache.set(k, v);
          }
        }
      }
    } catch {
      // first run, or a damaged file: start empty
    }
  }

  private scheduleSave(): void {
    if (!this.file || !this.persist()) {
      return;
    }
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), SAVE_DELAY_MS);
  }

  private async save(): Promise<void> {
    if (!this.storageDir || !this.file) {
      return;
    }
    try {
      await vscode.workspace.fs.createDirectory(this.storageDir);
      const body = JSON.stringify([...this.cache.entries()]);
      await vscode.workspace.fs.writeFile(this.file, Buffer.from(body, 'utf8'));
    } catch (err) {
      log.warn(`Could not save check results: ${(err as Error).message}`);
    }
  }

  dispose(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      void this.save();
    }
  }
}
