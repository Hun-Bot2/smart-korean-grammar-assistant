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
  dictionaryContent,
  needsSync,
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
 * The words live in settings. Bareun gets a copy under the dictionary's name, but
 * only when the user asks for a sync: it has no way to add one word, so every
 * sync sends and replaces the whole dictionary.
 */
export class CustomDictionaryService {
  private readonly synced = new vscode.EventEmitter<void>();
  readonly onDidSync = this.synced.event;

  constructor(
    private readonly credentials: Credentials,
    private readonly memory: vscode.Memento
  ) {}

  dispose(): void {
    this.synced.dispose();
  }

  /** Whether there are words here, or gone from here, that Bareun does not know of. */
  needsSync(): boolean {
    const { domainName, sets } = getCustomDictionaryConfig();
    return needsSync(this.memory.get<DictionarySync>(LAST_SYNC), domainName, sets);
  }

  /** Undefined if the dictionary is off. */
  inUse(): DictionaryInUse | undefined {
    const { enabled, domainName, sets } = getCustomDictionaryConfig();
    if (!enabled || !DOMAIN_NAME_PATTERN.test(domainName)) {
      return undefined;
    }
    const last = this.memory.get<DictionarySync>(LAST_SYNC);
    if (last?.name === domainName && !last.assumed) {
      return { name: domainName, traces: last.traces, synced: true, unsettled: unsettledTraces(last, Date.now()) };
    }
    const traces = last?.name === domainName ? last.traces : guessedTraces(sets);
    return { name: domainName, traces, synced: false, unsettled: [] };
  }

  /**
   * Before a change made here: what Bareun has does not change with it, so no
   * answer does. Without a sync from here to go by, the guess has to be kept.
   */
  private async keepGuess(): Promise<void> {
    const { enabled, domainName: name, sets } = getCustomDictionaryConfig();
    if (enabled && DOMAIN_NAME_PATTERN.test(name) && this.memory.get<DictionarySync>(LAST_SYNC)?.name !== name) {
      const guess: DictionarySync = { name, assumed: true, traces: guessedTraces(sets), at: 0, changed: [] };
      await this.memory.update(LAST_SYNC, guess);
    }
  }

  /** The dictionaries that already hold the word. */
  lookup(word: string): DictKey[] {
    const { sets } = getCustomDictionaryConfig();
    return DICT_KEYS.filter((k) => sets[k].includes(word.trim()));
  }

  /** Adds the word here and turns the dictionary on. `word` must have passed validateDictWord(). */
  async addEntry(word: string, dictKey: DictKey): Promise<boolean> {
    const entries = getCustomDictionaryConfig().sets[dictKey];
    if (entries.includes(word)) {
      notify('info', `'${word}' 단어는 이미 ${DICT_CATEGORY_LABELS[dictKey].title}에 있습니다.`, {
        '사전 보기': () => vscode.commands.executeCommand('bkga.showCustomDictionary'),
      });
      return false;
    }
    await this.keepGuess();
    await updateSetting(`customDictionary.${dictKey}`, [...entries, word]);
    if (!getCustomDictionaryConfig().enabled) {
      await updateSetting('customDictionary.enabled', true);
    }
    return true;
  }

  /** False if none of the words is in there. */
  async removeEntries(words: readonly string[], dictKey: DictKey): Promise<boolean> {
    const entries = getCustomDictionaryConfig().sets[dictKey];
    const left = entries.filter((e) => !words.includes(e));
    if (left.length === entries.length) {
      return false;
    }
    await this.keepGuess();
    await updateSetting(`customDictionary.${dictKey}`, left);
    return true;
  }

  /** Ask for the name Bareun keeps the dictionary under, and turn it on. */
  private async ensureReady(): Promise<boolean> {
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

  /** Sends the whole dictionary. Only for when the user asked for it. */
  async sync(): Promise<boolean> {
    if (!getCustomDictionaryConfig().enabled) {
      notify('warning', '사용자 사전이 꺼져 있습니다.', {
        '켜고 동기화하기': async () => (await this.ensureReady()) && this.sync(),
      });
      return false;
    }
    if (!(await this.ensureReady())) {
      return false;
    }
    const cfg = getCustomDictionaryConfig();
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
            await this.sync();
          }
        },
      });
      return false;
    }
    if (DICT_KEYS.every((k) => cfg.sets[k].length === 0) && !(await confirmEmptying(cfg.domainName))) {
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
      notify('warning', `사용자 사전을 동기화하지 못했습니다.${why}`, { '다시 동기화': () => this.sync() });
      return false;
    }
    const last = this.memory.get<DictionarySync>(LAST_SYNC);
    await this.memory.update(LAST_SYNC, {
      ...afterSync(last, cfg.domainName, wordTraces(cfg.sets), Date.now()),
      content: dictionaryContent(cfg.sets),
    });
    this.synced.fire();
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

/**
 * For a dictionary synced by an earlier version, or from another computer. The
 * words in the settings are the best guess; without any, it may concern every text.
 */
function guessedTraces(sets: CustomDictionaryConfig['sets']): readonly string[] {
  const traces = wordTraces(sets);
  return traces.length > 0 ? traces : [''];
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
