import * as vscode from 'vscode';
import { Checker } from '../check/checker';
import { DocState } from '../check/documentIssues';
import { kindOf } from '../check/source';
import { getConfig, updateSetting } from '../config';
import { BAREUN_URL } from '../constants';
import { count } from '../core/numbers';
import { log } from '../logger';
import { clearFlash, flashStatus, notify } from '../notify';

/**
 * Run a check the user asked for and say what they need to know about it: why
 * nothing was checked, or which sentences are missing. Returns the state if
 * there is something to show or fix. `again` runs the same command once more;
 * `within` is the part of the document it is for.
 */
export async function checkNow(
  checker: Checker,
  doc: vscode.TextDocument,
  again: () => unknown,
  within?: vscode.Range
): Promise<DocState | undefined> {
  const openSetting = (key: string) => () => vscode.commands.executeCommand('workbench.action.openSettings', key);
  const enterKey = async () => {
    if (await vscode.commands.executeCommand('bkga.setApiKey')) {
      await again();
    }
  };

  if (!kindOf(doc)) {
    notify('warning', '이 파일은 검사할 수 없습니다. Markdown(.md), MDX(.mdx), 텍스트(.txt) 문서를 검사합니다.');
    return undefined;
  }
  if (!checker.canCheck(doc)) {
    notify('warning', '검사 대상으로 정한 파일이 아닙니다.', { '검사 대상 바꾸기': openSetting('bkga.includePaths') });
    return undefined;
  }
  clearFlash();
  const result = await checker.check(doc, within);
  if (!result) {
    return undefined; // the check that took over will tell
  }

  const { end, state } = result;
  const { unanswered = 0, error } = state;
  const soFar = state.shown.length > 0 ? ' 지금까지 받은 결과는 표시했습니다.' : '';
  if (end === 'stopped') {
    flashStatus(`BKGA: 검사를 멈췄습니다.${soFar}`);
    return undefined;
  }
  if (end === 'edited') {
    notify('info', `검사하는 동안 바뀐 문장 ${count(unanswered)}개는 검사하지 못했습니다.`, { '다시 검사': again });
    return state;
  }

  switch (state.status) {
    case 'ok':
      if (unanswered > 0) {
        notify('warning', `바른AI의 답을 받지 못해 문장 ${count(unanswered)}개를 검사하지 못했습니다.`, { '다시 검사': again });
      }
      return state;
    case 'noKey':
      // What is found on this computer, now or in an earlier check, needs no key.
      if (state.shown.length === 0) {
        await enterKey();
        return undefined;
      }
      notify('warning', `API 키가 없어 문장 ${count(unanswered)}개를 검사하지 못했습니다.`, {
        'API 키 입력하고 검사하기': enterKey,
      });
      return state;
    case 'disabled':
      notify('warning', '맞춤법 검사가 꺼져 있습니다.', {
        '켜고 검사하기': async () => {
          await updateSetting('enabled', true, doc.uri);
          await again();
        },
      });
      return undefined;
    case 'tooLarge':
      notify(
        'warning',
        `문서가 ${count(doc.getText().length)}자라 검사하지 않았습니다. 한도는 ${count(getConfig(doc.uri).maxDocumentLength)}자입니다.`,
        { '한도 바꾸기': openSetting('bkga.maxDocumentLength') }
      );
      return undefined;
    default:
      break;
  }

  const [text, buttons] = ((): [string, Record<string, () => unknown>] => {
    switch (error?.kind) {
      case 'auth':
        return [error.message, { 'API 키 다시 입력하고 검사하기': enterKey }];
      case 'quota':
        return [error.message, { '바른AI 열기': () => vscode.env.openExternal(vscode.Uri.parse(BAREUN_URL)) }];
      case 'endpoint':
        return [error.message, { '설정 열기': openSetting('bkga.bareun.endpoint') }];
      case 'internal':
        return [error.message, { '로그 보기': () => log.show() }];
      default:
        return [error?.message ?? '검사하지 못했습니다.', { '다시 검사': again, '로그 보기': () => log.show() }];
    }
  })();
  notify(error?.kind === 'auth' ? 'error' : 'warning', text + soFar, buttons);
  return undefined;
}
