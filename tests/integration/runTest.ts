import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runTests } from '@vscode/test-electron';
import { startMockBareun } from './mockBareun';

async function main() {
  const mock = await startMockBareun();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bkga-it-'));
  fs.mkdirSync(path.join(userDataDir, 'User'), { recursive: true });
  // A v1-style user setting: activation must move it to SecretStorage.
  fs.writeFileSync(
    path.join(userDataDir, 'User', 'settings.json'),
    JSON.stringify({
      'bkga.bareun.apiKey': 'it-test-key-0001',
      'bkga.bareun.endpoint': `http://127.0.0.1:${mock.port}/bareun.RevisionService/CorrectError`,
      'workbench.startupEditor': 'none',
      'security.workspace.trust.enabled': false,
    })
  );
  try {
    await runTests({
      version: process.env.VSCODE_VERSION || 'stable',
      extensionDevelopmentPath: path.resolve(__dirname, '../../..'),
      extensionTestsPath: path.resolve(__dirname, 'suite/index'),
      launchArgs: ['--user-data-dir', userDataDir, '--disable-extensions', '--skip-welcome', '--skip-release-notes'],
      extensionTestsEnv: { BKGA_MOCK_PORT: String(mock.port), BKGA_USER_SETTINGS: path.join(userDataDir, 'User', 'settings.json') },
    });
  } finally {
    mock.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
