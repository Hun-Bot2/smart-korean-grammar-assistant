import * as vscode from 'vscode';
import { log } from './logger';

const SECRET_ID = 'bkga.bareun.apiKey';
const LEGACY_SETTING = 'bareun.apiKey';

/**
 * The Bareun API key lives in VS Code SecretStorage (OS keychain), never in
 * settings.json where Settings Sync, dotfile repos or screen shares leak it.
 */
export class Credentials implements vscode.Disposable {
  private cache: string | undefined;
  private loaded = false;
  private readonly emitter = new vscode.EventEmitter<void>();
  private readonly subscription: vscode.Disposable;
  readonly onDidChange = this.emitter.event;

  constructor(private readonly secrets: vscode.SecretStorage) {
    this.subscription = secrets.onDidChange((e) => {
      if (e.key === SECRET_ID) {
        this.loaded = false;
        this.emitter.fire();
      }
    });
  }

  async getApiKey(): Promise<string | undefined> {
    // A miss is not cached: right after start-up the keychain can answer late,
    // and remembering "no key" would leave the session keyless until reload.
    if (!this.loaded || !this.cache) {
      this.cache = (await this.secrets.get(SECRET_ID))?.trim() || undefined;
      this.loaded = true;
    }
    return this.cache;
  }

  async setApiKey(key: string): Promise<void> {
    await this.secrets.store(SECRET_ID, key.trim());
    this.cache = key.trim();
    this.loaded = true;
  }

  async clearApiKey(): Promise<void> {
    await this.secrets.delete(SECRET_ID);
    this.cache = undefined;
    this.loaded = true;
  }

  /**
   * v1 kept the key in settings. Move a user-level key into SecretStorage and
   * erase it from settings. A key found in workspace settings is never used.
   */
  async migrateFromSettings(): Promise<void> {
    const config = vscode.workspace.getConfiguration('bkga');
    const inspected = config.inspect<string>(LEGACY_SETTING);
    const globalKey = inspected?.globalValue?.trim();

    if (globalKey) {
      // A key typed into settings is the user's latest intent (often a renewed
      // key, or one entered from a window still running v1): it replaces the
      // stored one instead of being dropped in favour of a stale secret.
      if ((await this.getApiKey()) !== globalKey) {
        await this.setApiKey(globalKey);
      }
      await config.update(LEGACY_SETTING, undefined, vscode.ConfigurationTarget.Global);
      log.info('Moved the API key from user settings to secure storage.');
      vscode.window.showInformationMessage(
        'BKGA: API 키를 settings.json에서 OS 보안 저장소로 옮겼습니다. 설정 파일에는 더 이상 키가 남지 않습니다.'
      );
    }

    if (inspected?.workspaceValue || inspected?.workspaceFolderValue) {
      log.warn('An API key was found in workspace settings; it is ignored.');
      const remove = '워크스페이스 설정에서 삭제';
      const choice = await vscode.window.showWarningMessage(
        'BKGA: 워크스페이스 설정(.vscode/settings.json)에 API 키가 있습니다. 저장소에 커밋되면 유출되므로 사용하지 않습니다.',
        remove
      );
      if (choice === remove) {
        if (inspected.workspaceValue) {
          await config.update(LEGACY_SETTING, undefined, vscode.ConfigurationTarget.Workspace);
        }
        for (const folder of vscode.workspace.workspaceFolders ?? []) {
          const folderConfig = vscode.workspace.getConfiguration('bkga', folder.uri);
          if (folderConfig.inspect<string>(LEGACY_SETTING)?.workspaceFolderValue) {
            await folderConfig.update(
              LEGACY_SETTING,
              undefined,
              vscode.ConfigurationTarget.WorkspaceFolder
            );
          }
        }
      }
    }
  }

  dispose(): void {
    this.subscription.dispose();
    this.emitter.dispose();
  }
}
