import { chmodSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { readRunsInWindow, summarizeRuns } from '../readRuns.mjs';
import { snapshot, tempTree, writeRun } from './fixtures.mjs';

const trees = [];
afterEach(() => trees.splice(0).forEach(tree => tree.dispose()));
const open = () => { const tree = tempTree(); trees.push(tree); return tree.root; };
// October 2026 in Asia/Shanghai: naive Run: values are owner-local (+08:00).
const OCTOBER = { start: '2026-10-01T00:00:00+08:00', end: '2026-11-01T00:00:00+08:00' };

it('places a run in the period of its Run: start, with a start-inclusive, end-exclusive window', async () => {
  const root = open();
  writeRun(root, { name: 'before', start: '2026-09-30 23:59' });
  writeRun(root, { name: 'first', start: '2026-10-01 00:00' });
  writeRun(root, { name: 'last', start: '2026-10-31 23:59' });
  writeRun(root, { name: 'after', start: '2026-11-01 00:00' });
  const { runs, skipped } = await readRunsInWindow(root, OCTOBER);
  expect(runs.map(run => run.name)).toEqual(['first', 'last']);
  expect(runs[0]).toMatchObject({ feature: 'BCIN-1', sourcePath: 'BCIN-1/runs/first/test-results.md',
    startedAt: '2026-09-30T16:00:00.000Z', inProgress: false });
  expect(skipped).toEqual([]);
});

it('reads every run when no window is given', async () => {
  const root = open();
  writeRun(root, { name: 'old', start: '2020-01-01 00:00' });
  writeRun(root, { feature: 'BCIN-2', name: 'new' });
  expect((await readRunsInWindow(root)).runs.map(run => `${run.feature}/${run.name}`)).toEqual(['BCIN-1/old', 'BCIN-2/new']);
});

it('counts running and paused runs as in progress', async () => {
  const root = open();
  writeRun(root, { name: 'running', start: '2026-10-05 09:00', state: '**running (TC-03)**' });
  writeRun(root, { name: 'paused', start: '2026-10-06 09:00', state: 'paused: env down' });
  writeRun(root, { name: 'done', start: '2026-10-07 09:00' });
  const { runs } = await readRunsInWindow(root, OCTOBER);
  expect(runs.map(run => [run.name, run.inProgress])).toEqual([['done', false], ['paused', true], ['running', true]]);
  expect(summarizeRuns(runs)).toMatchObject({ handled: 1, inProgress: 2 });
});

it('skips and lists a malformed run while the others still read', async () => {
  const root = open();
  writeRun(root, { name: 'good', start: '2026-10-05 09:00' });
  writeRun(root, { name: 'broken', text: 'Run: malformed\n' });
  writeRun(root, { name: 'bad-date', start: '2026-02-30 14:05' });
  const { runs, skipped } = await readRunsInWindow(root, OCTOBER);
  expect(runs.map(run => run.name)).toEqual(['good']);
  expect(skipped.map(entry => entry.sourcePath)).toEqual(['BCIN-1/runs/bad-date/test-results.md', 'BCIN-1/runs/broken/test-results.md']);
  expect(skipped[1].error).toMatch(/test-results.md: /);
});

it('summarizes TC counts from Summary, true/false fails, awaiting and blocked reasons', async () => {
  const root = open();
  writeRun(root, { name: 'a', start: '2026-10-05 09:00', candidates: [['real', 'seen', 'BCIN-9'], ['duplicate', '', 'BCIN-8'],
    ['false-alarm', 'env: outage'], [''], ['needs-info', 'ask']] });
  const { runs } = await readRunsInWindow(root, OCTOBER);
  const summary = summarizeRuns(runs);
  expect(summary.tc).toEqual({ pass: 9, fail: 2, blocked: 1, notRun: 1, total: 13 });
  expect(summary.trueFails).toEqual([
    { feature: 'BCIN-1', run: 'a', id: 'DC-1', verdict: 'real', jira: 'BCIN-9' },
    { feature: 'BCIN-1', run: 'a', id: 'DC-2', verdict: 'duplicate', jira: 'BCIN-8' }]);
  expect(summary.falseFails).toEqual([{ feature: 'BCIN-1', run: 'a', id: 'DC-3', reason: 'env: outage', reasonCategory: 'env' }]);
  expect(summary.awaiting.map(row => [row.id, row.verdict])).toEqual([['DC-4', ''], ['DC-5', 'needs-info']]);
  expect(summary.blocked).toEqual([{ feature: 'BCIN-1', run: 'a', kind: 'setup', cases: 'TC-11',
    finding: expect.stringContaining('TC-11 blocker'), nextAction: 'remove Browse right, re-run TC-11' }]);
});

it('never writes the qa-plans tree, even when the tree is read-only', async () => {
  const root = open();
  writeRun(root, { name: 'good' });
  writeRun(root, { name: 'broken', text: 'Run: malformed\n' });
  const before = snapshot(root);
  chmodSync(root, 0o555);
  try { await readRunsInWindow(root, OCTOBER); }
  finally { chmodSync(root, 0o755); }
  expect(snapshot(root)).toEqual(before);
});

it('rejects a missing root so a caller can mark its source failed', async () => {
  await expect(readRunsInWindow('/nonexistent/qa-plans-root', OCTOBER)).rejects.toThrow(/qa-plans root/);
});

it('reads per-platform feature folders under their own folder name and still skips malformed ones', async () => {
  const root = open();
  writeRun(root, { feature: 'BCIN-1140', name: 'base' });
  writeRun(root, { feature: 'BCIN-1140-authoring', name: '20261107-1616' });
  writeRun(root, { feature: 'BCIN-1140-web', name: 'w' });
  for (const feature of ['BCIN-1140-iOS', 'BCIN-1140-2', 'BCIN-1140_web', 'notes']) writeRun(root, { feature, name: 'x' });
  const { runs, skipped } = await readRunsInWindow(root);
  expect(runs.map(run => `${run.feature}/${run.name}`)).toEqual(['BCIN-1140/base', 'BCIN-1140-authoring/20261107-1616', 'BCIN-1140-web/w']);
  expect(runs[1]).toMatchObject({ sourcePath: 'BCIN-1140-authoring/runs/20261107-1616/test-results.md',
    lineage: expect.objectContaining({ executionId: 'BCIN-1140-authoring/20261107-1616' }) });
  expect(skipped).toEqual([]);
});
