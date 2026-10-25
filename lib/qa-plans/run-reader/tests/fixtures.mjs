import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const golden = readFileSync(new URL('../../tests/fixtures/run-golden/test-results.md', import.meta.url), 'utf8');

export function tempTree() {
  const root = mkdtempSync(join(tmpdir(), 'qa-plans-runs-'));
  return { root, dispose: () => rmSync(root, { recursive: true, force: true }) };
}

// Golden run with a chosen start, state and defect-candidate rows ([verdict, reason, jira]).
export function writeRun(root, { feature = 'BCIN-1', name = 'run-a', start = '2026-10-23 14:05', state = '**finished** 15:12',
  candidates = [['real', 'owner reproduced', 'BCIN-9']], text } = {}) {
  const dir = join(root, feature, 'runs', name);
  mkdirSync(dir, { recursive: true });
  const rows = candidates.map(([verdict, reason = '', jira = ''], index) => `| DC-${index + 1} | Finding ${index + 1} | Major | ${verdict} | ${reason} | ${jira} |`).join('\n');
  const body = text ?? golden.replace('2026-10-23 14:05', start)
    .replace(/^Run state: .*$/m, `Run state: ${state}`)
    .replace(/\| DC-1 \|[^\n]+/, rows);
  writeFileSync(join(dir, 'test-results.md'), body);
  return join(dir, 'test-results.md');
}

// Every file path with size and mtime, to prove a read left the tree untouched.
export function snapshot(root) {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return [[path, 'dir'], ...walk(path)];
    const stat = statSync(path);
    return [[path, `${stat.size}:${stat.mtimeMs}:${readFileSync(path, 'utf8')}`]];
  });
  return walk(root);
}
