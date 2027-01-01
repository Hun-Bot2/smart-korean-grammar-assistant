import * as vscode from 'vscode';
import { DocState } from '../check/documentIssues';
import { count } from '../core/numbers';
import { countByGroup, effort, GROUP_LABEL } from './labels';

const FIX_ALL = '클릭하면 문서 전체를 검사하고 고칩니다. (Cmd/Ctrl+K → A)';

/**
 * The state of the active document and one click for what to do next. The only
 * place that shows progress. Hidden for documents that are not checked.
 */
export class StatusBarManager implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem('bkga.status', vscode.StatusBarAlignment.Right, 100);

  constructor() {
    this.item.name = 'BKGA 한국어 맞춤법 검사';
  }

  dispose(): void {
    this.item.dispose();
  }

  hide(): void {
    this.item.hide();
  }

  show(state: DocState | undefined, enabled: boolean): void {
    const { item } = this;
    const { shown = [], unanswered = 0, notAsked = 0, progress, error } = state ?? {};
    item.backgroundColor = undefined;
    // Clicking BKGA fixes the document (text is sent only then), unless something is in the way.
    item.command = 'bkga.fixAll';

    switch (enabled ? state?.status : 'disabled') {
      case 'analyzing':
        item.text = `$(sync~spin) BKGA${progress ? ` ${progress}%` : ''}`;
        item.tooltip = '검사하고 있습니다.';
        break;
      case 'noKey':
        item.text = '$(key) BKGA: API 키 설정';
        item.tooltip = '바른AI API 키를 넣으면 맞춤법을 검사할 수 있습니다. 클릭하면 입력 창을 엽니다.';
        item.command = 'bkga.setApiKey';
        item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        break;
      case 'disabled':
        item.text = '$(circle-slash) BKGA';
        item.tooltip = 'BKGA가 꺼져 있습니다. 클릭하면 켭니다.';
        item.command = 'bkga.toggleEnabled';
        break;
      case 'tooLarge':
        item.text = '$(info) BKGA: 긴 문서';
        item.tooltip = '설정한 한도보다 긴 문서라 검사하지 않았습니다. 클릭하면 설정을 엽니다.';
        item.command = 'bkga.openSettings';
        break;
      case 'error': {
        const key = error?.kind === 'auth';
        item.text = '$(error) BKGA';
        item.tooltip = `${error?.message ?? '검사하지 못했습니다.'}\n${key ? '클릭하면 API 키를 다시 입력합니다.' : '클릭하면 다시 검사하고 고칩니다.'}`;
        item.command = key ? 'bkga.setApiKey' : 'bkga.fixAll';
        item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        break;
      }
      default: {
        if (!state?.cost) {
          item.text = '$(wand) BKGA';
          item.tooltip = `${FIX_ALL}\n입력하는 동안에는 아무것도 보내지 않습니다.`;
          break;
        }
        const icon = unanswered > 0 ? 'warning' : shown.length + notAsked > 0 ? 'wand' : 'check';
        item.text = `$(${icon}) BKGA${shown.length > 0 ? ` ${shown.length}` : ''}`;
        item.tooltip = summary(state);
      }
    }
    item.show();
  }
}

/** Per-category bars in the theme's category colours: proportions at a glance. */
function summary({ shown, ignored, unanswered, notAsked, cost }: DocState): vscode.MarkdownString {
  const md = new vscode.MarkdownString(undefined, true);
  md.supportHtml = true;
  const counts = countByGroup(shown);
  const none = `$(check) ${notAsked ? '선택한 부분에 ' : ''}고칠 곳이 없습니다.`;
  md.appendMarkdown(`${counts.length > 0 ? `**고칠 곳 ${shown.length}곳**` : none}\n\n`);
  const max = Math.max(...counts.map(([, n]) => n));
  for (const [group, n] of counts) {
    const bar = '█'.repeat(Math.max(1, Math.round((n / max) * 12)));
    md.appendMarkdown(`<span style="color:var(--vscode-bkga-${group});">${bar}</span> ${GROUP_LABEL[group]} ${n}  \n`);
  }
  const missing = unanswered && `$(warning) 검사하지 못한 문장이 ${count(unanswered)}개 있습니다.`;
  const outside = notAsked && `선택하지 않은 문장 ${count(notAsked)}개는 검사하지 않았습니다.`;
  const leftAlone = ignored.length > 0 && `무시한 문장 ${count(ignored.length)}개는 검사하지 않습니다.`;
  for (const line of [missing, outside, leftAlone, cost && `마지막 검사: ${effort(cost)}`, FIX_ALL]) {
    md.appendMarkdown(line ? `\n\n${line}` : '');
  }
  return md;
}
