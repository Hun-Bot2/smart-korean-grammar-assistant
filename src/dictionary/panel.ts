import * as vscode from 'vscode';
import { getConfig, getCustomDictionaryConfig } from '../config';
import { DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT } from '../constants';
import { DICT_CATEGORY_LABELS, DICT_KEYS, DictCategoryMeta, validateDictWord } from '../core/dictionaryWords';
import { escapeHtml } from '../core/escape';
import { CustomDictionaryService } from './service';

/** A read-only page with the words of the custom dictionary. No scripts run in it. */
export class CustomDictionaryPanel {
  private static current: CustomDictionaryPanel | undefined;

  static render(dictionary: CustomDictionaryService): void {
    const column = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
    if (CustomDictionaryPanel.current) {
      CustomDictionaryPanel.current.panel.reveal(column);
      CustomDictionaryPanel.current.update();
      return;
    }
    const panel = vscode.window.createWebviewPanel('bkgaCustomDictionary', 'BKGA 사용자 사전', column, {
      enableScripts: false,
      enableCommandUris: false,
      localResourceRoots: [],
    });
    CustomDictionaryPanel.current = new CustomDictionaryPanel(panel, dictionary);
  }

  static close(): void {
    CustomDictionaryPanel.current?.panel.dispose();
  }

  static refresh(): void {
    CustomDictionaryPanel.current?.update();
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly dictionary: CustomDictionaryService
  ) {
    this.update();
    panel.onDidDispose(() => {
      CustomDictionaryPanel.current = undefined;
    });
  }

  private update(): void {
    this.panel.webview.html = buildHtml(this.dictionary.needsSync());
  }
}

function buildHtml(needsSync: boolean): string {
  const cfg = getCustomDictionaryConfig();
  const endpoint = cfg.endpoint.trim() || DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT;
  const total = DICT_KEYS.reduce((n, k) => n + cfg.sets[k].length, 0);
  const e = escapeHtml;

  const section = (key: string, meta: DictCategoryMeta, items: readonly string[], takes: (word: string) => boolean) => {
    const body = items.length
      ? `<ul>${items.map((w) => `<li>${e(w)}${takes(w) ? '' : ' <span class="bad">동기화할 수 없음</span>'}</li>`).join('')}</ul>`
      : '<p class="empty">아직 단어가 없습니다.</p>';
    return `<section aria-labelledby="h-${key}">
      <h2 id="h-${key}">${e(meta.title)} <span class="count">${items.length}</span></h2>
      <p class="helper">${e(meta.helper)}</p>
      ${body}
    </section>`;
  };
  const sections = [
    ...DICT_KEYS.map((key) => section(key, DICT_CATEGORY_LABELS[key], cfg.sets[key], (w) => validateDictWord(w).ok)),
    section(
      'ignored',
      { title: '무시한 단어', helper: '사전에는 없지만 밑줄을 숨긴 단어' },
      getConfig().ignoreWords,
      () => true
    ),
  ].join('');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  body { padding: 16px; margin: 0; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
         color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  h1 { font-size: 1.4em; margin: 0 0 8px; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 16px; color: var(--vscode-descriptionForeground); }
  code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 1px 4px; border-radius: 3px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
  section { border: 1px solid var(--vscode-panel-border, var(--vscode-widget-border)); border-radius: 6px; padding: 12px; }
  h2 { font-size: 1.05em; margin: 0; display: flex; justify-content: space-between; }
  .count { color: var(--vscode-descriptionForeground); font-weight: normal; }
  .helper { margin: 2px 0 10px; color: var(--vscode-descriptionForeground); }
  ul { list-style: none; padding: 0; margin: 0; max-height: 200px; overflow-y: auto; }
  li { padding: 4px 6px; border-bottom: 1px solid var(--vscode-widget-border, transparent); }
  .bad { color: var(--vscode-editorWarning-foreground); font-size: 0.9em; }
  .empty { color: var(--vscode-descriptionForeground); font-style: italic; margin: 0; }
  .hint { margin-top: 16px; color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
  <h1>사용자 사전 · ${cfg.enabled ? '사용 중' : '꺼짐'}</h1>
  <div class="meta">
    <span>이름 <code>${e(cfg.domainName || '아직 없음')}</code></span>
    <span>서버 <code>${e(endpoint)}</code></span>
    <span>단어 ${total}개</span>
    <span>${needsSync ? '바른AI 동기화 전' : total > 0 ? '바른AI와 동기화됨' : ''}</span>
  </div>
  <div class="grid">${sections}</div>
  <p class="hint">밑줄 친 단어에서 <code>Cmd/Ctrl + .</code> → “사용자 사전에 추가”를 고르거나, 단어에 커서를 두고 명령 팔레트에서
  <code>BKGA: 커서 위치 단어(또는 선택)를 사용자 사전에 추가</code>를 실행하세요.
  단어는 이 컴퓨터의 설정에 저장하고, <code>BKGA: 사용자 사전 동기화</code>를 실행할 때만 바른AI로 보냅니다.</p>
</body>
</html>`;
}
