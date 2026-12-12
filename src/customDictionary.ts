import * as vscode from 'vscode';
import { BareunError, DictSetPayload, UpdateCustomDictionaryRequest, updateCustomDictionary } from './bareunClient';
import { configTarget, CustomDictionaryConfig, getCustomDictionaryConfig } from './config';
import { DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT } from './constants';
import { validateEndpoint } from './core/endpoint';
import { Credentials } from './credentials';
import {
  DICT_CATEGORY_LABELS,
  DICT_KEYS,
  DictKey,
  DOMAIN_NAME_PATTERN,
  validateDictWord,
} from './customDictionaryMeta';
import { log } from './logger';

export type CustomDictionarySnapshot = Record<DictKey, string[]>;

export type SyncResult = 'synced' | 'skipped' | 'failed';

export class CustomDictionaryService implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  /** Fired after a successful sync: analysis results may change. */
  readonly onDidSync = this.emitter.event;

  constructor(private readonly credentials: Credentials) {}

  dispose(): void {
    this.emitter.dispose();
  }

  isEnabled(): boolean {
    return getCustomDictionaryConfig().enabled;
  }

  getSnapshot(): CustomDictionarySnapshot {
    return getCustomDictionaryConfig().sets;
  }

  lookup(word: string): DictKey[] {
    const trimmed = word.trim();
    if (!trimmed) {
      return [];
    }
    const sets = this.getSnapshot();
    return DICT_KEYS.filter((k) => sets[k].includes(trimmed));
  }

  async addEntry(rawWord: unknown, dictKey: DictKey): Promise<boolean> {
    const checked = validateDictWord(rawWord);
    if (!checked.ok) {
      vscode.window.showWarningMessage(`BKGA: ${checked.reason}`);
      return false;
    }
    const word = checked.word;
    const key = `customDictionary.${dictKey}`;
    const entries = getCustomDictionaryConfig().sets[dictKey];
    if (entries.includes(word)) {
      vscode.window.showInformationMessage(`'${word}'은(는) 이미 ${DICT_CATEGORY_LABELS[dictKey].title}에 있습니다.`);
      return false;
    }
    await vscode.workspace
      .getConfiguration('bkga')
      .update(key, [...entries, word], configTarget('bkga', key));
    log.info(`Custom dictionary: added an entry to ${dictKey}.`);
    return true;
  }

  async removeEntry(rawWord: unknown, dictKey: DictKey): Promise<boolean> {
    const checked = validateDictWord(rawWord);
    if (!checked.ok) {
      vscode.window.showWarningMessage(`BKGA: ${checked.reason}`);
      return false;
    }
    const key = `customDictionary.${dictKey}`;
    const entries = getCustomDictionaryConfig().sets[dictKey];
    if (!entries.includes(checked.word)) {
      return false;
    }
    await vscode.workspace
      .getConfiguration('bkga')
      .update(key, entries.filter((e) => e !== checked.word), configTarget('bkga', key));
    log.info(`Custom dictionary: removed an entry from ${dictKey}.`);
    return true;
  }

  /** Ask once to turn the dictionary on and name it, so first use is not a dead end. */
  async ensureReady(): Promise<boolean> {
    const cfg = getCustomDictionaryConfig();
    if (cfg.enabled && DOMAIN_NAME_PATTERN.test(cfg.domainName)) {
      return true;
    }
    const domainName = await vscode.window.showInputBox({
      title: 'BKGA 사용자 사전 만들기',
      prompt: '바른AI 서버에서 이 사전을 구분할 이름 (영문, 숫자, -, _). 같은 이름의 사전은 동기화 시 통째로 교체됩니다.',
      value: cfg.domainName || 'my-dictionary',
      ignoreFocusOut: true,
      validateInput: (v) =>
        DOMAIN_NAME_PATTERN.test(v.trim()) ? undefined : '영문, 숫자, -, _ 만 사용해 1~64자로 입력하세요.',
    });
    if (!domainName) {
      return false;
    }
    const config = vscode.workspace.getConfiguration('bkga');
    await config.update('customDictionary.domainName', domainName.trim(), configTarget('bkga', 'customDictionary.domainName'));
    await config.update('customDictionary.enabled', true, configTarget('bkga', 'customDictionary.enabled'));
    return true;
  }

  async sync(options: { silent?: boolean } = {}): Promise<SyncResult> {
    const cfg = getCustomDictionaryConfig();
    if (!cfg.enabled) {
      if (!options.silent) {
        vscode.window.showWarningMessage('BKGA: 사용자 사전이 꺼져 있습니다 (bkga.customDictionary.enabled).');
      }
      return 'skipped';
    }
    if (!DOMAIN_NAME_PATTERN.test(cfg.domainName)) {
      vscode.window.showWarningMessage('BKGA: 사용자 사전 도메인 이름은 영문, 숫자, -, _ 1~64자여야 합니다.');
      return 'skipped';
    }
    const endpoint = validateEndpoint(cfg.endpoint, DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT);
    if (!endpoint.ok) {
      vscode.window.showErrorMessage(`BKGA: ${endpoint.reason}`);
      return 'skipped';
    }
    const apiKey = await this.credentials.getApiKey();
    if (!apiKey) {
      const action = 'API 키 설정';
      vscode.window
        .showWarningMessage('BKGA: 사용자 사전을 동기화하려면 API 키가 필요합니다.', action)
        .then((c) => c === action && vscode.commands.executeCommand('bkga.setApiKey'));
      return 'skipped';
    }

    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'BKGA: 사용자 사전 동기화 중' },
        () => updateCustomDictionary(endpoint.url, apiKey, buildPayload(cfg))
      );
    } catch (err) {
      const message = err instanceof BareunError || err instanceof Error ? err.message : String(err);
      log.error(`Custom dictionary sync failed: ${message}`);
      const retry = '다시 시도';
      void vscode.window
        .showErrorMessage(`BKGA: 사용자 사전 동기화 실패: ${message}`, retry)
        .then((choice) => (choice === retry ? this.sync(options) : undefined));
      return 'failed';
    }
    this.emitter.fire();
    if (!options.silent) {
      vscode.window.setStatusBarMessage('$(check) BKGA: 사용자 사전 동기화 완료', 3000);
    }
    return 'synced';
  }
}

export function buildPayload(cfg: CustomDictionaryConfig): UpdateCustomDictionaryRequest {
  const set = (
    entries: string[],
    name: string,
    type: DictSetPayload['type'] = 'WORD_LIST'
  ): DictSetPayload | undefined => {
    const items: Record<string, number> = {};
    for (const entry of entries) {
      const checked = validateDictWord(entry);
      if (checked.ok) {
        items[checked.word] = 1;
      }
    }
    return Object.keys(items).length ? { items, type, name } : undefined;
  };
  return {
    domain_name: cfg.domainName,
    dict: {
      domain_name: cfg.domainName,
      np_set: set(cfg.sets.npSet, 'np_set'),
      cp_set: set(cfg.sets.cpSet, 'cp_set'),
      cp_caret_set: set(cfg.sets.cpCaretSet, 'cp_caret_set', 'WORD_LIST_COMPOUND'),
      vv_set: set(cfg.sets.vvSet, 'vv_set'),
      va_set: set(cfg.sets.vaSet, 'va_set'),
    },
  };
}
