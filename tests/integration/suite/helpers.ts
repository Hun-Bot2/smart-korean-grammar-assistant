import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

const userData = process.env.BKGA_USER_DATA!;
export const workspace = process.env.BKGA_WORKSPACE!;
export const mockUrl = `http://127.0.0.1:${process.env.BKGA_MOCK_PORT}`;
export const userSettings = path.join(userData, 'User', 'settings.json');

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Every request the mock server got so far. */
export async function requests(): Promise<any[]> {
  return (await (await fetch(`${mockUrl}/__requests`)).json()) as any[];
}

/** The texts sent while `action` ran. */
export async function sentDuring(action: () => unknown): Promise<string[]> {
  const before = (await requests()).length;
  await action();
  return (await requests()).slice(before).map((r) => r.body.document?.content ?? JSON.stringify(r.body));
}

/** The pieces in what was sent, in the order of the alphabet. */
export const piecesOf = (sent: readonly string[]) => sent.flatMap((content) => content.split('\n\n')).sort();

export async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, ms = 10000): Promise<T> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const v = await fn();
    if (v) {
      return v;
    }
    await sleep(100);
  }
  throw new Error('timed out');
}

export async function openMarkdown(content: string): Promise<vscode.TextDocument> {
  const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content });
  await vscode.window.showTextDocument(doc);
  return doc;
}

export const check = () => vscode.commands.executeCommand('bkga.analyzeDocument');
export const fixAll = () => vscode.commands.executeCommand('bkga.fixAll');

export const bkgaDiagnostics = (uri: vscode.Uri) =>
  vscode.languages.getDiagnostics(uri).filter((d) => d.source === 'BKGA');

/** The flagged texts of a document, in order. */
export const flagged = (doc: vscode.TextDocument) =>
  bkgaDiagnostics(doc.uri)
    .sort((a, b) => a.range.start.compareTo(b.range.start))
    .map((d) => doc.getText(d.range));

export const setGlobal = (key: string, value: unknown) =>
  vscode.workspace.getConfiguration('bkga').update(key, value, vscode.ConfigurationTarget.Global);

/** Run `action` with a dictionary of these words, for the mock server. */
export async function withDictionary(words: string[], action: () => unknown, name = 'it-dictionary'): Promise<void> {
  const settings = {
    endpoint: `${mockUrl}/bareun.CustomDictionaryService/UpdateCustomDictionary`,
    domainName: name,
    cpSet: words,
    enabled: true,
  };
  for (const [key, value] of Object.entries(settings)) {
    await setGlobal(`customDictionary.${key}`, value);
  }
  try {
    await action();
  } finally {
    for (const key of Object.keys(settings).reverse()) {
      await setGlobal(`customDictionary.${key}`, undefined);
    }
  }
}

/** Collect the messages shown while `action` runs instead of showing them, and press `button` where there is one. */
export async function messagesDuring(action: () => unknown, button?: string): Promise<string[]> {
  const shown: string[] = [];
  const names = ['showInformationMessage', 'showWarningMessage', 'showErrorMessage'] as const;
  const window = vscode.window as any;
  const original = names.map((n) => window[n]);
  names.forEach(
    (n) =>
      (window[n] = async (message: string, ...rest: any[]) => {
        shown.push([message, rest[0]?.detail].filter(Boolean).join('\n'));
        return rest.includes(button) ? button : undefined;
      })
  );
  try {
    await action();
  } finally {
    names.forEach((n, i) => (window[n] = original[i]));
  }
  return shown;
}

/** Answer every quick pick and input box while `action` runs. */
export async function answering<T>(
  { pick, input }: { pick?: (items: any[]) => unknown; input?: string },
  action: () => T
): Promise<Awaited<T>> {
  const window = vscode.window as any;
  const { showQuickPick, showInputBox } = window;
  window.showQuickPick = async (items: any) => pick?.(await items);
  window.showInputBox = async () => input;
  try {
    return await action();
  } finally {
    Object.assign(window, { showQuickPick, showInputBox });
  }
}

/** Every file below `dir` whose path matches. */
export function findFiles(dir: string, match: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? findFiles(full, match) : match.test(full) ? [full] : [];
  });
}

export const resultFiles = () => findFiles(path.join(userData, 'User', 'globalStorage'), /results-v\d\.json$/);

export const readLog = () =>
  findFiles(path.join(userData, 'logs'), /BKGA\.log$/)
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');
