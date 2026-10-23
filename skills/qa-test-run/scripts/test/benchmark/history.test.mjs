import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { generateBenchmark } from '../../lib/benchmark/generate.mjs';
import { tree, run } from './fixtures.mjs';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function report(seed, instant = '2026-10-23T10:00:00Z') {
  const f = await tree(); fixtures.push(f);
  await seed(f.root);
  await generateBenchmark({ root: f.root, now: () => new Date(instant), jira: async () => { throw new Error('offline'); } });
  return readFile(join(f.root, 'BENCHMARK.md'), 'utf8');
}

it('uses the newest 10 judged candidates across history, excluding blank and needs-info rows', async () => {
  const text = await report(async root => {
    await run(root, { name: 'z-older', timestamp: '2026-08-01T09:00:00Z', candidates: [['real'], ['false-alarm', 'tool'], ['false-alarm', 'tool']] });
    await run(root, { name: 'a-newer', candidates: [['duplicate', 'BCIN-9'], ['real'], ['real'], ...Array.from({ length: 6 }, () => ['false-alarm', 'env: outage']), ['needs-info'], ['']] });
    await run(root, { name: 'future', timestamp: '2026-10-24 14:05', candidates: [['real']] });
  });
  expect(text).toContain('**Below target: 3 / 10 (30.0%)');
  expect(text.indexOf('**Below target: 3 / 10 (30.0%)')).toBeLessThan(text.indexOf('## Overall'));
  expect(text).toContain('Top false-alarm reason: **env** (6 of 7 false alarms in the last 10 judged candidates).');
  expect(text).toContain('| Overall | 3 / 9 (33.3%) | 1 | 0 | 1 |');
});

it('uses inclusive 30-day bounds and owner-local naive timestamps independently of the host zone', async () => {
  const text = await report(async root => {
    await run(root, { name: 'exact-start', timestamp: '2026-09-23 18:00', candidates: [['real']] });
    await run(root, { name: 'offset-start', timestamp: '2026-09-23T03:00:00-07:00', candidates: [['duplicate', 'BCIN-9']] });
    await run(root, { name: 'too-old', timestamp: '2026-09-23T09:59:59Z', candidates: [['false-alarm', 'tool']] });
    await run(root, { name: 'exact-end', timestamp: '2026-10-23T10:00:00Z', candidates: [['real']] });
  });
  expect(text).toContain('| Overall | 3 / 3 (100.0%) | 0 | 0 | 0 |');
  expect(text).not.toContain('| BCIN-1/too-old |');
  expect(text).toContain('Last 10 judged candidates: 3 / 4 (75.0%); 4 available.');
});

it('benchmarks existing compact run timestamps as owner-local Shanghai time', async () => {
  const text = await report(root => run(root, {
    name: '20261023-0931', timestamp: '20261023-0931', candidates: [['real']],
  }));
  expect(text).toContain('| Overall | 1 / 1 (100.0%) | 0 | 0 | 0 |');
  expect(text).toContain('| BCIN-1/20261023-0931 | 1 / 1 (100.0%)');
});

it('shows no data clearly and does not highlight a below-target window with fewer than 10 judged candidates', async () => {
  const empty = await report(async () => {});
  expect(empty).toContain('| Overall | 0 / 0 (no data) | 0 | 0 | 0 |');
  expect(empty).toContain('Last 10 judged candidates: 0 / 0 (no data); 0 available.');
  const partial = await report(root => run(root, { candidates: [['false-alarm', 'plan']] }));
  expect(partial).toContain('Last 10 judged candidates: 0 / 1 (0.0%); 1 available.');
  expect(partial).not.toContain('**Below target');
});

it('breaks equal run timestamps by feature/run name and candidate document order, with alphabetical reason ties', async () => {
  const text = await report(async root => {
    await run(root, { name: 'z-last', candidates: [['false-alarm', 'tool'], ['false-alarm', 'tool'], ['false-alarm', 'tool'], ['false-alarm', 'env'], ['false-alarm', 'env'], ['false-alarm', 'env'], ['real'], ['real'], ['real']] });
    await run(root, { name: 'a-first', candidates: [['real'], ['false-alarm', 'plan']] });
  });
  expect(text).toContain('**Below target: 3 / 10 (30.0%)');
  expect(text).toContain('Top false-alarm reason: **env** (3 of 7 false alarms');
});

it('rejects impossible local calendar dates rather than rolling them into another month', async () => {
  await expect(report(root => run(root, { timestamp: '2026-02-30 14:05' }))).rejects.toThrow(/test-results.md: invalid run timestamp/);
  await expect(report(root => run(root, { timestamp: '20260230-1405' }))).rejects.toThrow(/test-results.md: invalid run timestamp/);
});
