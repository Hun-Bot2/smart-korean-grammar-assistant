import * as vscode from 'vscode';

let channel: vscode.LogOutputChannel | undefined;

export function initLogger(): vscode.LogOutputChannel {
  channel = vscode.window.createOutputChannel('BKGA', { log: true });
  return channel;
}

/**
 * Never log document text, API keys or response bodies here: the log is often
 * pasted into public bug reports.
 */
export const log = {
  info: (msg: string) => channel?.info(msg),
  warn: (msg: string) => channel?.warn(msg),
  error: (msg: string) => channel?.error(msg),
  show: () => channel?.show(true),
};
