import * as fs from 'fs';
import * as path from 'path';
import Mocha from 'mocha';
import * as vscode from 'vscode';

/** Runs inside VS Code. The report goes to a file: VS Code's own output drowns the console. */
export function run(): Promise<void> {
  const mocha = new Mocha({ ui: 'bdd', timeout: 20000 });
  for (const file of ['extension', 'documents', 'privacy', 'dictionary', 'ignoring', 'editing', 'cost', 'plan', 'failures']) {
    mocha.addFile(path.resolve(__dirname, `${file}.test.js`)); // in this order
  }
  const report: string[] = [];
  return new Promise((resolve, reject) => {
    const runner = mocha.run((failures) => {
      report.push('', `${runner.stats?.passes ?? 0} passing, ${failures} failing`);
      fs.writeFileSync(process.env.BKGA_REPORT!, report.join('\n'));
      if (failures) {
        reject(new Error(`${failures} tests failed`));
      } else {
        resolve();
      }
    });
    runner.on('suite', (suite) => suite.title && report.push('', suite.title));
    runner.on('pass', (test) => report.push(`  ✔ ${test.title}`));
    runner.on('fail', (test, err) => {
      // The window is on a real screen: a click or another tab can get in the way.
      const inFront = vscode.window.tabGroups.activeTabGroup.activeTab?.label ?? 'no tab';
      report.push(`  ✖ ${test.fullTitle()}`, `      in front: ${inFront}`, `${err.stack}`.replace(/^/gm, '      '));
    });
  });
}
