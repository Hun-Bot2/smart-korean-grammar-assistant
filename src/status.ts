import * as vscode from 'vscode';
import { CategoryGroup, categoryInfo } from './core/categories';

const GROUPS: CategoryGroup[] = ['spelling', 'spacing', 'vocabulary', 'other'];
const GROUP_LABEL: Record<CategoryGroup, string> = {
  spelling: '맞춤법',
  spacing: '띄어쓰기',
  vocabulary: '어휘',
  other: '기타',
};
import { DocState } from './diagnostics';

/** Shows the state of the active document only; hidden for non-Markdown editors. */
export class StatusBarManager implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(
    'bkga.status',
    vscode.StatusBarAlignment.Right,
    100
  );

  constructor() {
    this.item.name = 'BKGA 한국어 문법 검사';
  }

  update(state: DocState | undefined, relevant: boolean, diagnosticCount: number): void {
    if (!relevant) {
      this.item.hide();
      return;
    }
    this.item.backgroundColor = undefined;
    // One action: clicking BKGA fixes the document (text is sent only now).
    this.item.command = 'bkga.fixAll';

    switch (state?.status) {
      case 'analyzing':
        this.item.text = '$(sync~spin) BKGA';
        this.item.tooltip = '한국어 문법을 검사하고 있습니다…';
        break;
      case 'noKey':
        this.item.text = '$(key) BKGA: API 키 설정';
        this.item.tooltip = '바른 API 키를 설정하면 전체 고치기를 쓸 수 있습니다.';
        this.item.command = 'bkga.setApiKey';
        this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        break;
      case 'disabled':
        this.item.text = '$(circle-slash) BKGA';
        this.item.tooltip = '이 문서는 검사하지 않습니다 (비활성화 또는 includePaths 밖). 클릭하면 켜고 끕니다.';
        this.item.command = 'bkga.toggleEnabled';
        break;
      case 'tooLarge':
        this.item.text = '$(info) BKGA: 문서가 큼';
        this.item.tooltip = '문서가 bkga.maxDocumentLength보다 커서 검사하지 않았습니다.';
        this.item.command = 'bkga.openSettings';
        break;
      case 'error':
        this.item.text = '$(error) BKGA';
        this.item.tooltip = `검사 실패: ${state.error?.message ?? '알 수 없는 오류'}\n클릭하면 로그를 엽니다.`;
        this.item.command = 'bkga.showLog';
        this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        break;
      case 'ok':
        this.item.text = diagnosticCount > 0 ? `$(wand) BKGA ${diagnosticCount}` : '$(check) BKGA';
        this.item.tooltip = this.breakdown(state, diagnosticCount);
        break;
      default:
        this.item.text = '$(wand) BKGA';
        this.item.tooltip = '클릭하거나 Cmd/Ctrl+K → G → Shift+F: 문서를 바른으로 보내 전체 고치기.\n입력하는 동안에는 아무것도 보내지 않습니다.';
    }
    this.item.show();
  }

  /** Per-category bars in the theme's category colours: proportions at a glance. */
  private breakdown(state: DocState, count: number): vscode.MarkdownString {
    const md = new vscode.MarkdownString(undefined, true);
    md.supportHtml = true;
    if (count === 0) {
      md.appendMarkdown('$(check) 이 문서에는 고칠 곳이 없습니다.');
      return md;
    }
    const counts = new Map<CategoryGroup, number>();
    for (const issue of state.issues) {
      const g = categoryInfo(issue.category).group;
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const max = Math.max(...counts.values());
    md.appendMarkdown(`**고칠 곳 ${count}개**\n\n`);
    for (const g of GROUPS) {
      const n = counts.get(g);
      if (!n) {
        continue;
      }
      const bar = '█'.repeat(Math.max(1, Math.round((n / max) * 12)));
      md.appendMarkdown(
        `<span style="color:var(--vscode-bkga-${g});">${bar}</span> ${GROUP_LABEL[g]} ${n}  \n`
      );
    }
    md.appendMarkdown('\n$(wand) 클릭하거나 `Cmd/Ctrl+K` → `G` → `Shift+F`로 전체 고치기');
    return md;
  }

  dispose(): void {
    this.item.dispose();
  }
}
