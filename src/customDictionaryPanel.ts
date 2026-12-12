import * as vscode from 'vscode';
import { getCustomDictionaryConfig } from './config';
import { DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT } from './constants';
import { escapeHtml } from './core/escape';
import { DICT_CATEGORY_LABELS, DICT_KEYS } from './customDictionaryMeta';

export class CustomDictionaryPanel {
  private static current: CustomDictionaryPanel | undefined;

  static render(): void {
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
    CustomDictionaryPanel.current = new CustomDictionaryPanel(panel);
  }

  static refresh(): void {
    CustomDictionaryPanel.current?.update();
  }

  private constructor(private readonly panel: vscode.WebviewPanel) {
    this.update();
    panel.onDidDispose(() => {
      CustomDictionaryPanel.current = undefined;
    });
  }

  private update(): void {
    this.panel.webview.html = buildHtml();
  }
}

function buildHtml(): string {
  const cfg = getCustomDictionaryConfig();
  const endpoint = cfg.endpoint.trim() || DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT;
  const total = DICT_KEYS.reduce((n, k) => n + cfg.sets[k].length, 0);
  const e = escapeHtml;

  const sections = DICT_KEYS.map((key) => {
    const meta = DICT_CATEGORY_LABELS[key];
    const items = cfg.sets[key];
    const body = items.length
      ? `<ul>${items.map((w) => `<li>${e(w)}</li>`).join('')}</ul>`
      : '<p class="empty">아직 단어가 없습니다.</p>';
    return `<section aria-labelledby="h-${key}">
      <h2 id="h-${key}">${e(meta.title)} <span class="count">${items.length}</span></h2>
      <p class="subtitle">${e(meta.subtitle)}</p>
      <p class="helper">${e(meta.helper)}</p>
      ${body}
    </section>`;
  }).join('');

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
  .subtitle { margin: 2px 0 6px; font-size: 0.85em; color: var(--vscode-textLink-foreground); }
  .helper { margin: 0 0 10px; color: var(--vscode-descriptionForeground); }
  ul { list-style: none; padding: 0; margin: 0; max-height: 200px; overflow-y: auto; }
  li { padding: 4px 6px; border-bottom: 1px solid var(--vscode-widget-border, transparent); }
  .empty { color: var(--vscode-descriptionForeground); font-style: italic; margin: 0; }
  .hint { margin-top: 16px; color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
  <h1>사용자 사전 · ${cfg.enabled ? '사용 중' : '꺼짐'}</h1>
  <div class="meta">
    <span>도메인 <code>${e(cfg.domainName || '미설정')}</code></span>
    <span>엔드포인트 <code>${e(endpoint)}</code></span>
    <span>총 ${total}개</span>
  </div>
  <div class="grid">${sections}</div>
  <p class="hint">밑줄 친 단어에서 <code>Cmd/Ctrl + .</code> → “사용자 사전에 추가”를 고르거나, 텍스트를 선택한 뒤 명령 팔레트에서
  <code>BKGA: 선택 텍스트를 사용자 사전에 추가</code>를 실행하세요.</p>
</body>
</html>`;
}
