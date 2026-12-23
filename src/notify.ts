import * as vscode from 'vscode';

type Level = 'info' | 'warning' | 'error';

/**
 * Show a message whose buttons each run something. Returns at once: a notice
 * must never hold up the command that shows it.
 */
export function notify(level: Level, message: string, buttons: Record<string, () => unknown> = {}): void {
  const { showInformationMessage, showWarningMessage, showErrorMessage } = vscode.window;
  const show = { info: showInformationMessage, warning: showWarningMessage, error: showErrorMessage }[level];
  clearFlash();
  void show(`BKGA: ${message}`, ...Object.keys(buttons)).then((choice) => choice && buttons[choice]());
}

const FLASH_MS = 6000;
let flash: vscode.Disposable | undefined;

/**
 * A line in the status bar, gone after a few seconds or once there is newer
 * news. VS Code cuts it off at 40% of the window's width: keep it short.
 */
export function flashStatus(message: string): void {
  clearFlash();
  flash = vscode.window.setStatusBarMessage(message, FLASH_MS);
}

export function clearFlash(): void {
  flash?.dispose();
  flash = undefined;
}
