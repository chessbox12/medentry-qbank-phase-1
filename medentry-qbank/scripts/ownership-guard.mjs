import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readlinkSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const [command, snapshotArgument, reportDirectoryArgument, ...roleArguments] = process.argv.slice(2);
const root = process.cwd();
const snapshotPath = resolve(root, snapshotArgument || '.orchestrator/ownership-baseline.json');

const ignoredPrefixes = [
  '.git/',
  '.orchestrator/',
  'node_modules/',
  'dist/',
  'test-results/',
  'playwright-report/',
  'evaluation/local/',
  'evaluation/diffs/generated/',
  // Private candidate contents are outside the shared ownership inventory.
  // Per-role native sandboxes make this tree read-only for question_data and
  // unreadable/read-only for every other worker and the integrator.
  'data/imported/',
];
const ignoredExact = new Set(['evaluation/diffs/latest-run.json']);
const rolePaths = {
  reference: ['evaluation/workstreams/autonomous-reference.md', 'orchestration/checkpoints/reference.md'],
  practice: ['src/pages/Practice.tsx', 'src/styles/practice.css', 'tests/e2e/practice.spec.ts', 'orchestration/checkpoints/practice.md'],
  questions: ['src/pages/Exam.tsx', 'src/components/CalculatorPanel.tsx', 'src/styles/questions.css', 'tests/e2e/questions.spec.ts', 'orchestration/checkpoints/questions.md'],
  review: ['src/pages/Results.tsx', 'src/pages/Review.tsx', 'src/styles/review.css', 'tests/e2e/review.spec.ts', 'orchestration/checkpoints/review.md'],
  mocks: ['src/pages/Mocks.tsx', 'src/pages/History.tsx', 'src/styles/mocks.css', 'tests/e2e/mocks.spec.ts', 'orchestration/checkpoints/mocks.md'],
  qa: ['tests/e2e/qa.spec.ts', 'evaluation/workstreams/autonomous-qa.md', 'orchestration/checkpoints/qa.md'],
  question_data: ['scripts/question-import/contract.ts', 'scripts/question-import/import-bank.ts', 'scripts/question-import/validate.ts', 'tests/import/question-import.test.ts', 'evaluation/workstreams/question-data.md', 'orchestration/checkpoints/question_data.md'],
  sidebar: ['src/pages/SidebarPages.tsx', 'src/styles/sidebar-pages.css', 'tests/e2e/sidebar.spec.ts', 'evaluation/workstreams/sidebar.md', 'orchestration/checkpoints/sidebar.md'],
};
const rolePrefixes = {};
const allowed = new Set(Object.values(rolePaths).flat());

function roleOwns(role, path) {
  return rolePaths[role]?.includes(path) || (rolePrefixes[role] ?? []).some((prefix) => path.startsWith(prefix));
}

function isAllowed(path) {
  return allowed.has(path) || Object.values(rolePrefixes).flat().some((prefix) => path.startsWith(prefix));
}

function shouldIgnore(path) {
  return ignoredExact.has(path)
    || ignoredPrefixes.some((prefix) => path.startsWith(prefix))
    || /^data\/[^/]+\.sqlite(?:-.+)?$/.test(path);
}

function inventory(directory = root, output = {}) {
  for (const name of readdirSync(directory)) {
    const absolute = resolve(directory, name);
    const path = relative(root, absolute).replaceAll('\\', '/');
    if (shouldIgnore(`${path}/`) || shouldIgnore(path)) continue;
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink()) {
      const targetHash = createHash('sha256').update(readlinkSync(absolute)).digest('hex');
      output[path] = `symlink:${targetHash}`;
    } else if (stat.isDirectory()) inventory(absolute, output);
    else if (stat.isFile()) output[path] = createHash('sha256').update(readFileSync(absolute)).digest('hex');
  }
  return output;
}

if (command === 'snapshot') {
  const files = inventory();
  const unsafeSymlinks = Object.entries(files).filter(([, digest]) => digest.startsWith('symlink:')).map(([path]) => path).sort();
  if (unsafeSymlinks.length) throw new Error(`Ownership snapshot refuses pre-existing symlinks: ${unsafeSymlinks.join(', ')}`);
  writeFileSync(snapshotPath, `${JSON.stringify({ createdAt: new Date().toISOString(), files }, null, 2)}\n`);
  process.stdout.write(`Ownership baseline saved to ${relative(root, snapshotPath)}\n`);
} else if (command === 'check') {
  if (!existsSync(snapshotPath)) throw new Error(`Ownership baseline is missing: ${snapshotPath}`);
  const before = JSON.parse(readFileSync(snapshotPath, 'utf8')).files;
  const after = inventory();
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort();
  const violations = changed.filter((path) => !isAllowed(path) || after[path]?.startsWith('symlink:'));
  process.stdout.write(`${JSON.stringify({ changed, violations }, null, 2)}\n`);
  if (violations.length) process.exitCode = 1;
} else if (command === 'check-reports') {
  if (!existsSync(snapshotPath)) throw new Error(`Ownership baseline is missing: ${snapshotPath}`);
  const reportDirectory = resolve(root, reportDirectoryArgument || '');
  const before = JSON.parse(readFileSync(snapshotPath, 'utf8')).files;
  const after = inventory();
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort();
  const violations = [];
  const claimed = new Set();
  for (const role of roleArguments) {
    if (!Object.hasOwn(rolePaths, role)) {
      violations.push(`unknown role: ${role}`);
      continue;
    }
    const reportPath = resolve(reportDirectory, `${role}.json`);
    if (!existsSync(reportPath)) {
      violations.push(`missing report: ${role}`);
      continue;
    }
    let report;
    try { report = JSON.parse(readFileSync(reportPath, 'utf8')); }
    catch { violations.push(`invalid JSON report: ${role}`); continue; }
    if (report?.role !== role || !Array.isArray(report?.filesChanged) || report.filesChanged.some((path) => typeof path !== 'string')) {
      violations.push(`invalid report contract: ${role}`);
      continue;
    }
    for (const path of report.filesChanged) {
      if (!roleOwns(role, path)) violations.push(`${role} reported non-owned path: ${path}`);
      else claimed.add(path);
    }
  }
  for (const path of changed) {
    if (!isAllowed(path)) continue;
    if (after[path]?.startsWith('symlink:')) {
      violations.push(`changed worker path is a symlink: ${path}`);
      continue;
    }
    if (!claimed.has(path)) violations.push(`changed worker path was not reported by its owner: ${path}`);
  }
  process.stdout.write(`${JSON.stringify({ changed, claimed: [...claimed].sort(), violations }, null, 2)}\n`);
  if (violations.length) process.exitCode = 1;
} else {
  process.stderr.write('Usage: node scripts/ownership-guard.mjs <snapshot|check|check-reports> [snapshot-file] [report-directory roles...]\n');
  process.exitCode = 2;
}
