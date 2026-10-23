import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { generateBenchmark } from '../../lib/benchmark/generate.mjs';
import { tree, run } from './fixtures.mjs';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function setup() { const f = await tree(); fixtures.push(f); return f.root; }
const now = () => new Date('2026-10-23T10:00:00Z');
const offline = async () => { throw new Error('unreachable'); };

it('aggregates several real run folders without changing human verdicts, reasons, Jira, or plan bytes', async () => {
  const root = await setup();
  const first = await run(root, { candidates: [['real', 'owner reproduced', 'BCIN-9'], ['duplicate', 'BCIN-8'], ['false-alarm', 'env: outage'], ['needs-info', 'ask owner'], ['']], heldBack: true });
  const second = await run(root, { feature: 'BCIN-2', name: 'run-b', runner: 'codex', model: 'sol', candidates: [['false-alarm', 'env - stale build'], ['false-alarm', 'plan wrong expectation']] });
  await generateBenchmark({ root, now, jira: offline });
  const report = await readFile(join(root, 'BENCHMARK.md'), 'utf8');
  expect(report).toContain('| Overall | 2 / 5 (40.0%) | 1 | 1 | 1 |');
  expect(report).toContain('| BCIN-1/run-a | 2 / 3 (66.7%) | 1 | 1 | 1 |');
  expect(report).toContain('| BCIN-2 | 0 / 2 (0.0%) | 0 | 0 | 0 |');
  expect(report).toContain('| codex / sol | 0 / 2 (0.0%) | 0 | 0 | 0 |');
  expect(report).toContain('| env | 2 |');
  expect(report).toContain('| plan | 1 |');
  expect(report).toContain('Skipped: Jira unavailable');
  expect(await readFile(first.file, 'utf8')).toBe(first.text);
  expect(await readFile(second.file, 'utf8')).toBe(second.text);
  expect((await readdir(root)).sort()).toEqual(['BCIN-1', 'BCIN-2', 'BENCHMARK.md']);
});

it('reports all fixed reason categories and blank reasons without counting duplicate explanation text', async () => {
  const root = await setup();
  await run(root, { candidates: [['false-alarm', 'test-object: wrong setup'], ['false-alarm', 'by-design - documented'], ['false-alarm', 'tool: missed'], ['false-alarm'], ['duplicate', 'BCIN-99 is env issue']] });
  await generateBenchmark({ root, now, jira: offline });
  const report = await readFile(join(root, 'BENCHMARK.md'), 'utf8');
  expect(report).toContain('| Overall | 1 / 5 (20.0%) | 0 | 0 | 0 |');
  for (const reason of ['test-object', 'by-design', 'tool', 'unspecified']) expect(report).toContain(`| ${reason} | 1 |`);
  expect(report).not.toContain('| env |');
});

it('does not silently skip a run directory with no results document', async () => {
  const root = await setup();
  const source = await run(root);
  await rm(source.file);
  await expect(generateBenchmark({ root, now, jira: offline })).rejects.toThrow(/test-results.md.*cannot read file/);
});
