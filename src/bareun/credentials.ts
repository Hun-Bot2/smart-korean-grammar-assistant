import * as vscode from 'vscode';
import { BAREUN_URL } from '../constants';
import { findKeyInSettings, parseApiKey } from '../core/apiKey';
import { describeError } from '../core/bareunError';
import { log } from '../logger';
import { notify } from '../notify';

const SECRET_ID = 'bkga.bareun.apiKey';
const LEGACY_SETTING = 'bareun.apiKey';

/**
 * The Bareun API key lives in VS Code SecretStorage (OS keychain), never in
 * settings.json where Settings Sync, dotfile repos or screen shares leak it.
 */
export class Credentials implements vscode.Disposable {
  private cache: string | undefined;
  private moved: Promise<void> = Promise.resolve();
  private readonly emitter = new vscode.EventEmitter<void>();
  private readonly subscription: vscode.Disposable;
  /** The key was set, replaced or deleted, here or in another window. */
  readonly onDidChange = this.emitter.event;

  constructor(private readonly secrets: vscode.SecretStorage) {
    this.subscription = secrets.onDidChange((e) => {
      if (e.key === SECRET_ID) {
        this.cache = undefined;
        this.emitter.fire();
      }
    });
  }

  dispose(): void {
    this.subscription.dispose();
    this.emitter.dispose();
  }

  async getApiKey(): Promise<string | undefined> {
    await this.moved;
    // A miss is not cached: right after start-up the keychain can answer late,
    // and remembering "no key" would leave the session keyless until reload.
    this.cache ??= parseApiKey(await this.secrets.get(SECRET_ID));
    return this.cache;
  }

  /** Expects a key that passed parseApiKey(). */
  async setApiKey(key: string): Promise<void> {
    await this.keep(key);
    // What is left in the settings is older or malformed, and would be reported at every start.
    const config = vscode.workspace.getConfiguration('bkga');
    if (config.inspect(LEGACY_SETTING)?.globalValue !== undefined) {
      try {
        await config.update(LEGACY_SETTING, undefined, vscode.ConfigurationTarget.Global);
      } catch (err) {
        log.warn(`settings.json에서 API 키를 지우지 못했습니다: ${describeError(err)}`);
      }
    }
  }

  private async keep(key: string): Promise<void> {
    await this.secrets.store(SECRET_ID, key);
    this.cache = key;
  }

  async clearApiKey(): Promise<void> {
    await this.secrets.delete(SECRET_ID);
    this.cache = undefined;
  }

  /** Move a key out of the user settings, where v1.0 kept it. getApiKey() waits for this. */
  moveFromSettings(): Promise<void> {
    this.moved = this.moved.then(() => this.moveKey()).catch((err) => log.error(`API 키를 옮기지 못했습니다: ${describeError(err)}`));
    return this.moved;
  }

  private async moveKey(): Promise<void> {
    const config = vscode.workspace.getConfiguration('bkga');
    const written = config.inspect<string>(LEGACY_SETTING)?.globalValue?.trim();
    if (!written) {
      return;
    }
    const openSettings = {
      '설정 열기': () => vscode.commands.executeCommand('workbench.action.openSettingsJson'),
    };
    const key = parseApiKey(written);
    if (!key) {
      notify(
        'warning',
        'settings.json에 적힌 API 키의 형식이 올바르지 않습니다. bkga.bareun.apiKey 값을 지우고 API 키를 다시 입력해 주세요.',
        { 'API 키 입력': () => vscode.commands.executeCommand('bkga.setApiKey'), ...openSettings }
      );
      return;
    }
    // A key typed into settings is the user's latest intent (often a renewed
    // key, or one entered from a window still running v1): it replaces the
    // stored one instead of being dropped in favour of a stale secret.
    if (parseApiKey(await this.secrets.get(SECRET_ID)) !== key) {
      await this.keep(key);
    }
    try {
      await config.update(LEGACY_SETTING, undefined, vscode.ConfigurationTarget.Global);
    } catch (err) {
      log.warn(`settings.json에서 API 키를 지우지 못했습니다: ${describeError(err)}`);
      notify(
        'warning',
        'API 키가 settings.json에 남아 있습니다. bkga.bareun.apiKey 값을 직접 지워 주세요. 키는 보안 저장소에 저장했습니다.',
        openSettings
      );
      return;
    }
    log.info('API 키를 settings.json에서 보안 저장소로 옮겼습니다.');
    notify(
      'info',
      'API 키를 settings.json에서 보안 저장소로 옮겼습니다. 설정 파일을 동기화하거나 공유했다면 키를 새로 발급받아 주세요.',
      { '바른AI 열기': () => vscode.env.openExternal(vscode.Uri.parse(BAREUN_URL)) }
    );
  }

  /**
   * v1.0 also accepted a key in workspace settings, a file that is usually
   * committed. It is never used; the user is told where it is.
   */
  async warnAboutWorkspaceKeys(): Promise<void> {
    const files = (vscode.workspace.workspaceFolders ?? []).map((f) =>
      vscode.Uri.joinPath(f.uri, '.vscode', 'settings.json')
    );
    if (vscode.workspace.workspaceFile?.scheme === 'file') {
      files.push(vscode.workspace.workspaceFile);
    }
    for (const file of files) {
      const text = await readText(file);
      const at = text === undefined ? undefined : findKeyInSettings(text);
      if (at === undefined) {
        continue;
      }
      log.warn('프로젝트 설정 파일에 API 키가 있습니다. 이 키는 쓰지 않습니다.');
      notify(
        'warning',
        `${vscode.workspace.asRelativePath(file)}에 API 키가 있습니다. 저장소에 올라가면 유출되니 지워 주세요. 이미 올렸다면 키를 새로 발급받아 주세요.`,
        {
          '파일 열기': async () => {
            const doc = await vscode.workspace.openTextDocument(file);
            const pos = doc.positionAt(findKeyInSettings(doc.getText()) ?? 0);
            await vscode.window.showTextDocument(doc, { selection: new vscode.Range(pos, pos) });
          },
        }
      );
    }
  }
}

async function readText(file: vscode.Uri): Promise<string | undefined> {
  try {
    return Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8');
  } catch {
    return undefined; // no such file
  }
}
