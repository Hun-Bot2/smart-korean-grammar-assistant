/**
 * Fails when a package has a serious known vulnerability that nobody has looked
 * at (npm run audit). The extension ships no packages, but the tools that test,
 * build and publish it are packages, and they run next to the code.
 */
const { spawnSync } = require('child_process');

/** Looked at, and harmless as long as only `usedBy` needs the package. */
const ACCEPTED = [
  {
    id: 'GHSA-5c6j-r48x-rmvq',
    usedBy: ['mocha'],
    reason: 'mocha는 테스트를 병렬로 실행할 때만 이 패키지를 불러오고, 이 저장소는 병렬로 실행하지 않습니다.',
  },
];

const MINOR = ['info', 'low', 'moderate'];

/** Sorts the advisories of `npm audit --json`. `lock` is package-lock.json. */
function judge(report, lock, accepted = ACCEPTED) {
  if (!report.vulnerabilities) {
    // No answer from npm must not look like no vulnerabilities.
    throw new Error(`npm audit가 결과를 주지 않았습니다: ${report.message ?? '알 수 없는 응답'}`);
  }
  const result = { serious: [], accepted: [], minor: [] };
  for (const { via } of Object.values(report.vulnerabilities)) {
    // A string only names another package of the report.
    for (const { name, severity, title, url } of via.filter((v) => typeof v !== 'string')) {
      const id = url.split('/').pop();
      const usedBy = dependents(lock, name);
      const known = accepted.find((a) => a.id === id && usedBy.length > 0 && usedBy.every((p) => a.usedBy.includes(p)));
      const kind = MINOR.includes(severity) ? 'minor' : known ? 'accepted' : 'serious';
      result[kind].push({ id, name, severity, title, url, usedBy, reason: known?.reason });
    }
  }
  return result;
}

/** The packages that ask for `name`. The repository itself is `package.json`. */
function dependents(lock, name) {
  return Object.entries(lock.packages)
    .filter(([, p]) => [p.dependencies, p.devDependencies, p.optionalDependencies].some((d) => d && name in d))
    .map(([where]) => where.split('node_modules/').pop() || 'package.json');
}

if (require.main === module) {
  // npm exits with 1 when it finds anything, so only its output counts.
  const { stdout } = spawnSync('npm audit --json', { shell: true, encoding: 'utf8' });
  const { serious, accepted, minor } = judge(JSON.parse(stdout), require('../package-lock.json'));
  for (const a of accepted) {
    console.log(`확인함: ${a.name} ${a.id}. ${a.reason}`);
  }
  for (const a of serious) {
    console.error(`막음: ${a.name} (${a.severity}, ${a.usedBy.join(', ')}에서 사용) ${a.title}\n  ${a.url}`);
  }
  console.log(`심각한 취약점 ${serious.length}개, 확인한 취약점 ${accepted.length}개, 가벼운 취약점 ${minor.length}개`);
  process.exitCode = serious.length ? 1 : 0;
}

module.exports = { ACCEPTED, judge };
