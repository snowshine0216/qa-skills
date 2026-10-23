import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const golden = await readFile(new URL('../../../../../lib/qa-plans/tests/fixtures/run-golden/test-results.md', import.meta.url), 'utf8');
export async function tree() {
  const root = await mkdtemp(join(tmpdir(), 'qa-benchmark-'));
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}
export async function run(root, { feature = 'BCIN-1', name = 'run-a', timestamp = '2026-10-23 14:05', runner = 'grok', model = 'native', candidates = [], heldBack = false } = {}) {
  const dir = join(root, feature, 'runs', name);
  await mkdir(dir, { recursive: true });
  const rows = candidates.map(([verdict, reason = '', jira = ''], index) => `| DC-${index + 1} | Finding ${index + 1} | Major | ${verdict} | ${reason} | ${jira} |`).join('\n');
  const text = golden.replace('2026-10-23 14:05', timestamp)
    .replace('Runner: grok (native)', `Runner: ${runner} · Model: ${model}`)
    .replace(/\| DC-1 \|[^\n]+/, rows)
    .replace('| Finding | Kind | Cases | State | Next action |', '| Finding | Kind | Cases | State | Next action | Verdict |')
    .replace('| --- | --- | --- | --- | --- |\n| [I-01', '| --- | --- | --- | --- | --- | --- |\n| [I-01')
    .replace(/(\| \[(?:I-|TC-)[^\n]+)\|$/gm, '$1| |')
    .replace('retest with throttled network | |', `retest with throttled network | ${heldBack ? 'real' : ''} |`);
  const file = join(dir, 'test-results.md');
  await writeFile(file, text);
  return { file, text };
}
