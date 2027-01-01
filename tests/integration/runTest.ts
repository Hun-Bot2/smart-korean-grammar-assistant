import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runTests } from '@vscode/test-electron';
import { startMockBareun } from './mockBareun';

async function main() {
  const mock = await startMockBareun();
  const report = path.join(os.tmpdir(), `bkga-report-${process.pid}.txt`);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bkga-it-'));
  // A project that still has a key in its own settings, as v1.0 allowed, and
  // words, as 1.1.4 did. Were these used, no test would find '되요' flagged.
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bkga-ws-'));
  fs.mkdirSync(path.join(workspace, '.vscode'));
  fs.writeFileSync(
    path.join(workspace, '.vscode', 'settings.json'),
    JSON.stringify({
      'bkga.bareun.apiKey': 'workspace-key-0009',
      'bkga.ignoreWords': ['되요'],
      'bkga.customDictionary.enabled': true,
      'bkga.customDictionary.cpSet': ['되요'],
    })
  );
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
      launchArgs: [
        workspace,
        '--user-data-dir',
        userDataDir,
        '--disable-extensions',
        // Not the keychain of whoever runs this.
        '--use-inmemory-secretstorage',
        '--skip-welcome',
        '--skip-release-notes',
      ],
      extensionTestsEnv: {
        BKGA_MOCK_PORT: String(mock.port),
        BKGA_USER_DATA: userDataDir,
        BKGA_WORKSPACE: workspace,
        BKGA_REPORT: report,
      },
    });
  } finally {
    // Last, so that it is not lost in what VS Code prints about itself.
    console.log(`\n===== BKGA integration tests =====\n${fs.existsSync(report) ? fs.readFileSync(report, 'utf8') : 'no report'}`);
    fs.rmSync(report, { force: true });
    mock.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
