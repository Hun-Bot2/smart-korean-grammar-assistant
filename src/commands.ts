import * as vscode from 'vscode';
import { Credentials } from './bareun/credentials';
import { Checker } from './check/checker';
import { CheckStatus, DocumentIssues } from './check/documentIssues';
import { ResultStore } from './check/resultStore';
import { getConfig, updateSetting } from './config';
import { BAREUN_URL } from './constants';
import { parseApiKey } from './core/apiKey';
import {
  DICT_CATEGORY_LABELS,
  DICT_KEYS,
  DictKey,
  isDictKey,
  validateDictWord,
  validateWord,
} from './core/dictionaryWords';
import { count } from './core/numbers';
import { CustomDictionaryPanel } from './dictionary/panel';
import { CustomDictionaryService } from './dictionary/service';
import { log } from './logger';
import { flashStatus, notify } from './notify';
import { checkNow } from './ui/checkCommand';
import { addWordAtCursor, ignoreAtCursor } from './ui/cursorActions';
import { clearFixMarks } from './ui/fixFeedback';
import { effort, groupSummary } from './ui/labels';
import { applySuggestion, checkAndFix } from './ui/review';

export interface Services {
  extensionId: string;
  version: string;
  credentials: Credentials;
  results: ResultStore;
  documents: DocumentIssues;
  checker: Checker;
  dictionary: CustomDictionaryService;
}

/** Every command in package.json, one entry each. */
export function registerCommands(services: Services): vscode.Disposable {
  const { credentials, results, documents, checker, dictionary } = services;

  const withEditor = (fn: (editor: vscode.TextEditor) => unknown) => () => {
    const editor = vscode.window.activeTextEditor;
    return editor ? fn(editor) : undefined;
  };

  const commands: Record<string, (arg: unknown) => unknown> = {
    // ---- checking and fixing ----
    'bkga.fixAll': withEditor((e) => checkAndFix(checker, e, { review: false })),
    'bkga.fixDocument': withEditor((e) =>
      checkAndFix(checker, e, { review: true, within: e.selection.isEmpty ? undefined : e.selection })
    ),
    'bkga.fixSelection': withEditor((e) =>
      e.selection.isEmpty
        ? notify('warning', '고칠 부분을 먼저 선택해 주세요.')
        : checkAndFix(checker, e, { review: true, within: e.selection })
    ),
    'bkga.analyzeDocument': withEditor((e) => checkOnly(checker, e.document)),
    'bkga.applySuggestion': applySuggestion,

    // ---- words ----
    'bkga.ignoreAtCursor': withEditor((e) => ignoreAtCursor(documents, e)),
    'bkga.addWordAtCursor': withEditor((e) => addWordAtCursor(documents, e)),
    'bkga.ignoreWord': (arg) => ignoreWord(argument(arg).word),
    'bkga.addWordToCustomDictionary': (arg) => {
      const { word, suggestedDictKey } = argument(arg);
      return addWord(dictionary, word, isDictKey(suggestedDictKey) ? suggestedDictKey : undefined);
    },
    'bkga.addSelectionToCustomDictionary': withEditor((e) =>
      e.selection.isEmpty
        ? notify('warning', '사전에 넣을 단어를 먼저 선택해 주세요.')
        : addWord(dictionary, e.document.getText(e.selection))
    ),
    'bkga.removeWordFromCustomDictionary': async (arg) => {
      const { word, dictKey } = argument(arg);
      if (typeof word === 'string' && isDictKey(dictKey) && (await dictionary.removeEntry(word, dictKey))) {
        await dictionary.sync({ quiet: true });
      }
    },
    'bkga.syncCustomDictionary': () => dictionary.sync(),
    'bkga.showCustomDictionary': () => CustomDictionaryPanel.render(),

    // ---- API key and stored results ----
    'bkga.setApiKey': () => askForApiKey(credentials),
    'bkga.clearApiKey': async () => {
      const yes = '삭제';
      const choice = await vscode.window.showWarningMessage(
        'BKGA: 바른AI API 키를 삭제할까요?',
        { modal: true, detail: '이 컴퓨터에서만 지웁니다. 바른AI의 키는 그대로 남습니다.' },
        yes
      );
      if (choice === yes) {
        await credentials.clearApiKey();
        flashStatus('BKGA: API 키를 삭제했습니다.');
      }
    },
    'bkga.getApiKey': () => vscode.env.openExternal(vscode.Uri.parse(BAREUN_URL)),
    'bkga.clearResults': async () => {
      await results.clear();
      flashStatus('$(trash) BKGA: 저장된 결과를 지웠습니다. 다음 검사에서는 문서 전체를 다시 보냅니다.');
    },

    // ---- the extension itself ----
    'bkga.toggleEnabled': async () => {
      const enabled = !getConfig().enabled;
      await updateSetting('enabled', enabled);
      flashStatus(`BKGA를 ${enabled ? '켰습니다' : '껐습니다'}.`);
    },
    'bkga.openWalkthrough': () =>
      vscode.commands.executeCommand(
        'workbench.action.openWalkthrough',
        `${services.extensionId}#bkga.gettingStarted`,
        false
      ),
    'bkga.openSettings': () =>
      vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${services.extensionId}`),
    'bkga.showOutput': () => vscode.commands.executeCommand('workbench.actions.view.problems'),
    'bkga.showLog': () => log.show(),
    'bkga.debugStatus': () => logStatus(services),
  };

  return vscode.Disposable.from(
    ...Object.entries(commands).map(([id, run]) => vscode.commands.registerCommand(id, run))
  );
}

/** Command links and code actions pass their arguments as one object, sometimes in an array. */
function argument(raw: unknown): Record<string, unknown> {
  const arg = Array.isArray(raw) ? raw[0] : raw;
  return typeof arg === 'object' && arg !== null ? (arg as Record<string, unknown>) : {};
}

/** Underline what would change, without editing. */
async function checkOnly(checker: Checker, doc: vscode.TextDocument): Promise<void> {
  clearFixMarks(doc);
  const state = await checkNow(checker, doc, () => checkOnly(checker, doc));
  if (!state) {
    return;
  }
  const { shown, cost } = state;
  const result = shown.length
    ? `$(search) BKGA: 고칠 곳 ${shown.length}곳 (${groupSummary(shown)})`
    : '$(check) BKGA: 고칠 곳이 없습니다';
  flashStatus([result, cost && effort(cost)].filter(Boolean).join(' · '));
}

/** Whether there is a new key now. */
async function askForApiKey(credentials: Credentials): Promise<boolean> {
  const typed = await vscode.window.showInputBox({
    title: 'BKGA: API 키 설정',
    prompt: 'bareun.ai에서 발급받은 API 키를 붙여넣으세요. 이 컴퓨터의 보안 저장소에만 저장합니다.',
    password: true,
    ignoreFocusOut: true,
    placeHolder: 'koba-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX',
    validateInput: (v) =>
      !v.trim()
        ? 'API 키를 입력해 주세요.'
        : parseApiKey(v)
          ? undefined
          : 'API 키의 형식이 아닙니다. 공백이나 한글 없이 키만 붙여넣어 주세요.',
  });
  const key = parseApiKey(typed);
  if (key) {
    await credentials.setApiKey(key);
    flashStatus('$(key) BKGA: API 키를 저장했습니다. Cmd/Ctrl+K A로 문서를 고칩니다.');
  }
  return key !== undefined;
}

async function ignoreWord(raw: unknown): Promise<void> {
  const checked = validateWord(raw);
  if (!checked.ok) {
    return;
  }
  const words = getConfig().ignoreWords;
  if (!words.includes(checked.word)) {
    await updateSetting('ignoreWords', [...words, checked.word]);
  }
  flashStatus(`BKGA: '${checked.word}' 단어를 더 이상 표시하지 않습니다.`);
}

async function addWord(dictionary: CustomDictionaryService, raw: unknown, suggested?: DictKey): Promise<void> {
  const checked = validateDictWord(raw);
  if (!checked.ok) {
    notify('warning', checked.reason);
    return;
  }
  if (!(await dictionary.ensureReady())) {
    return;
  }
  const { word } = checked;
  const key = await pickDictionary(word, suggested);
  if (key && (await dictionary.addEntry(word, key)) && (await dictionary.sync({ quiet: true }))) {
    const { title } = DICT_CATEGORY_LABELS[key];
    flashStatus(`$(check) BKGA: '${word}' 단어를 ${title}에 넣었습니다. 1분 안에 검사에 반영됩니다.`);
  }
}

async function pickDictionary(word: string, suggested?: DictKey): Promise<DictKey | undefined> {
  const order = [...DICT_KEYS].sort((a, b) => Number(b === suggested) - Number(a === suggested));
  const picked = await vscode.window.showQuickPick(
    order.map((key) => ({
      label: DICT_CATEGORY_LABELS[key].title,
      description: key === suggested ? '바른AI 추천' : undefined,
      detail: DICT_CATEGORY_LABELS[key].helper,
      key,
    })),
    { title: `BKGA: '${word}' 단어를 넣을 사전`, ignoreFocusOut: true }
  );
  return picked?.key;
}

const STATUS_TEXT: Record<CheckStatus, string> = {
  idle: '검사 전',
  analyzing: '검사 중',
  ok: '마침',
  error: '마치지 못함',
  disabled: '꺼져 있음',
  noKey: 'API 키 없음',
  tooLarge: '한도보다 긴 문서',
};

/** For bug reports: states and counts only, nothing from the document or the settings' values. */
async function logStatus({ version, credentials, checker, documents }: Services): Promise<void> {
  const doc = vscode.window.activeTextEditor?.document;
  const state = doc && documents.get(doc.uri);
  const { enabled, endpoint } = getConfig(doc?.uri);
  const { wordsLeft, requestsPerSecond } = checker.plan;
  const lines = [
    '===== BKGA 상태 =====',
    `버전: BKGA ${version}, ${vscode.env.appName} ${vscode.version}, ${process.platform}`,
    `BKGA: ${enabled ? '켜짐' : '꺼짐'}`,
    `API 키: ${(await credentials.getApiKey()) ? '있음' : '없음'}`,
    `서버: ${endpoint.trim() ? '직접 지정' : '바른AI'}`,
    `요금제: ${wordsLeft === undefined ? '알 수 없음' : `${wordsLeft < Infinity ? `${count(wordsLeft)}어절 남음` : '제한 없음'}, 초당 요청 ${requestsPerSecond ?? '?'}건`}`,
    `문서: ${doc ? `${doc.languageId}, 검사 대상 ${checker.canCheck(doc) ? '맞음' : '아님'}` : '없음'}`,
    `마지막 검사: ${state ? `${STATUS_TEXT[state.status]}, 표시 ${state.shown.length}곳, 숨김 ${state.issues.length - state.shown.length}곳, 응답 없음 ${state.unanswered ?? 0}문장` : '없음'}`,
  ];
  lines.forEach((line) => log.info(line));
  log.show();
}
