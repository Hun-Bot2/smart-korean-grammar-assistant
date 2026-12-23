import * as vscode from 'vscode';
import { DictSetPayload, UpdateCustomDictionaryRequest, updateCustomDictionary } from '../bareun/client';
import { Credentials } from '../bareun/credentials';
import { CustomDictionaryConfig, getCustomDictionaryConfig, updateSetting } from '../config';
import { DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT } from '../constants';
import { BareunError, describeError } from '../core/bareunError';
import {
  DICT_CATEGORY_LABELS,
  DICT_KEYS,
  DictKey,
  DictionarySync,
  DOMAIN_NAME_PATTERN,
  afterSync,
  unsettledTraces,
  validateDictWord,
  wordTraces,
} from '../core/dictionaryWords';
import { validateEndpoint } from '../core/endpoint';
import { log } from '../logger';
import { flashStatus, notify } from '../notify';

/** The dictionary a check uses. */
export interface DictionaryInUse {
  name: string;
  /** Of the words Bareun has, see wordTraces(). */
  traces: readonly string[];
  /** Whether it got them from here. */
  synced: boolean;
  /** Of the words that some of its servers may not know about yet. */
  unsettled: readonly string[];
}

const LAST_SYNC = 'bkga.lastDictionarySync';

/**
 * The words live in settings; Bareun gets a copy under the dictionary's name.
 * Bareun has no way to add one word: every sync replaces the whole dictionary.
 */
export class CustomDictionaryService {
  constructor(
    private readonly credentials: Credentials,
    private readonly memory: vscode.Memento
  ) {}

  /** Undefined if the dictionary is off. */
  inUse(): DictionaryInUse | undefined {
    const { enabled, domainName, sets } = getCustomDictionaryConfig();
    if (!enabled || !DOMAIN_NAME_PATTERN.test(domainName)) {
      return undefined;
    }
    const last = this.memory.get<DictionarySync>(LAST_SYNC);
    if (last?.name === domainName) {
      return { name: domainName, traces: last.traces, synced: true, unsettled: unsettledTraces(last, Date.now()) };
    }
    // Synced by an earlier version, or from another computer. The words in the
    // settings are the best guess; without any, it may concern every text.
    const traces = wordTraces(sets);
    return { name: domainName, traces: traces.length > 0 ? traces : [''], synced: false, unsettled: [] };
  }

  /** The dictionaries that already hold the word. */
  lookup(word: string): DictKey[] {
    const { sets } = getCustomDictionaryConfig();
    return DICT_KEYS.filter((k) => sets[k].includes(word.trim()));
  }

  /** `word` must have passed validateDictWord(). */
  async addEntry(word: string, dictKey: DictKey): Promise<boolean> {
    const entries = getCustomDictionaryConfig().sets[dictKey];
    if (entries.includes(word)) {
      notify('info', `'${word}' 단어는 이미 ${DICT_CATEGORY_LABELS[dictKey].title}에 있습니다.`, {
        '사전 보기': () => vscode.commands.executeCommand('bkga.showCustomDictionary'),
      });
      return false;
    }
    await updateSetting(`customDictionary.${dictKey}`, [...entries, word]);
    return true;
  }

  async removeEntry(word: string, dictKey: DictKey): Promise<boolean> {
    const entries = getCustomDictionaryConfig().sets[dictKey];
    if (!entries.includes(word)) {
      return false;
    }
    await updateSetting(`customDictionary.${dictKey}`, entries.filter((e) => e !== word));
    return true;
  }

  /** Ask once to turn the dictionary on and name it, so first use is not a dead end. */
  async ensureReady(): Promise<boolean> {
    const cfg = getCustomDictionaryConfig();
    if (cfg.enabled && DOMAIN_NAME_PATTERN.test(cfg.domainName)) {
      return true;
    }
    const domainName = await vscode.window.showInputBox({
      title: 'BKGA: 사용자 사전 이름',
      prompt: '영문, 숫자, -, _로 정해 주세요. 바른AI에 같은 이름의 사전이 있으면 이 사전으로 바뀝니다.',
      value: cfg.domainName || 'my-dictionary',
      ignoreFocusOut: true,
      validateInput: (v) =>
        DOMAIN_NAME_PATTERN.test(v.trim()) ? undefined : '영문, 숫자, -, _로 64자까지 쓸 수 있습니다.',
    });
    if (!domainName) {
      return false;
    }
    await updateSetting('customDictionary.domainName', domainName.trim());
    await updateSetting('customDictionary.enabled', true);
    return true;
  }

  /** `quiet`: part of adding or removing a word, so only problems are reported. */
  async sync(options: { quiet?: boolean } = {}): Promise<boolean> {
    const cfg = getCustomDictionaryConfig();
    const prepare = async () => (await this.ensureReady()) && this.sync(options);
    if (!cfg.enabled) {
      if (!options.quiet) {
        notify('warning', '사용자 사전이 꺼져 있습니다.', { '켜고 동기화하기': prepare });
      }
      return false;
    }
    if (!DOMAIN_NAME_PATTERN.test(cfg.domainName)) {
      notify('warning', '사용자 사전의 이름이 없거나 올바르지 않습니다.', { '이름 정하기': prepare });
      return false;
    }
    const endpoint = validateEndpoint(cfg.endpoint, DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT);
    if (!endpoint.ok) {
      notify('warning', endpoint.reason, {
        '설정 열기': () =>
          vscode.commands.executeCommand('workbench.action.openSettings', 'bkga.customDictionary.endpoint'),
      });
      return false;
    }
    const apiKey = await this.credentials.getApiKey();
    if (!apiKey) {
      notify('warning', '사용자 사전을 동기화하려면 API 키가 필요합니다.', {
        'API 키 입력하고 동기화하기': async () => {
          if (await vscode.commands.executeCommand('bkga.setApiKey')) {
            await this.sync(options);
          }
        },
      });
      return false;
    }
    if (!options.quiet && DICT_KEYS.every((k) => cfg.sets[k].length === 0) && !(await confirmEmptying(cfg.domainName))) {
      return false;
    }

    const payload = buildPayload(cfg);
    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'BKGA: 사용자 사전을 동기화하고 있습니다' },
        () => updateCustomDictionary(endpoint.url, apiKey, payload)
      );
    } catch (err) {
      log.warn(`사용자 사전을 동기화하지 못했습니다: ${describeError(err)}`);
      const why = err instanceof BareunError ? ` ${err.message}` : '';
      notify('warning', `사용자 사전을 동기화하지 못했습니다.${why}`, { '다시 동기화': () => this.sync(options) });
      return false;
    }
    const last = this.memory.get<DictionarySync>(LAST_SYNC);
    await this.memory.update(LAST_SYNC, afterSync(last, cfg.domainName, wordTraces(cfg.sets), Date.now()));
    if (options.quiet) {
      return true;
    }
    // Only words typed into the settings by hand can be such.
    const leftOut = DICT_KEYS.flatMap((k) => cfg.sets[k]).filter((word) => !validateDictWord(word).ok).length;
    if (leftOut > 0) {
      notify('warning', `공백이나 문장 부호가 있는 단어 ${leftOut}개는 빼고 동기화했습니다.`, {
        '사전 보기': () => vscode.commands.executeCommand('bkga.showCustomDictionary'),
      });
    } else {
      flashStatus('$(check) BKGA: 사용자 사전을 동기화했습니다. 1분 안에 검사에 반영됩니다.');
    }
    return true;
  }
}

/** Without words here (a new computer, say), a sync would wipe the dictionary on the server. */
async function confirmEmptying(domainName: string): Promise<boolean> {
  const yes = '비우기';
  const choice = await vscode.window.showWarningMessage(
    `BKGA: 바른AI의 '${domainName}' 사전을 비울까요?`,
    { modal: true, detail: '이 컴퓨터의 사용자 사전에 단어가 없습니다. 동기화하면 바른AI에 있는 단어도 지워집니다.' },
    yes
  );
  return choice === yes;
}

function buildPayload(cfg: CustomDictionaryConfig): UpdateCustomDictionaryRequest {
  const set = (
    entries: string[],
    name: string,
    type: DictSetPayload['type'] = 'WORD_LIST'
  ): DictSetPayload | undefined => {
    const words = entries.map(validateDictWord).flatMap((c) => (c.ok ? [[c.word, 1] as const] : []));
    return words.length ? { items: Object.fromEntries(words), type, name } : undefined;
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
