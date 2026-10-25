import { readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { readRunsInWindow, summarizeRuns } from '../readRuns.mjs';
import { snapshot, tempTree, writeRun } from './fixtures.mjs';

const trees = [];
afterEach(() => trees.splice(0).forEach(tree => tree.dispose()));
const open = () => { const tree = tempTree(); trees.push(tree); return tree.root; };
const WINDOW = { start: '2026-10-24T12:46:58.015Z', end: '2026-10-25T12:46:58.015Z' };
const OLD = '2026-10-24T01:31:30.690680+00:00';

function invalidRun(root, name, start, variant) {
  const file = writeRun(root, { name, start });
  const text = readFileSync(file, 'utf8');
  const broken = variant === 'missing' ? text.replace(/## Summary[\s\S]*?(?=## Results)/, '')
    : text.replace('| **All** | 9 |', '| **All** | invalid |');
  return writeRun(root, { name, text: broken });
}

it.each(['missing', 'malformed'])('excludes timestamp-known older and end-boundary runs before %s Summary validation', async variant => {
  const root = open();
  invalidRun(root, 'old', OLD, variant);
  invalidRun(root, 'end', WINDOW.end, variant);
  writeRun(root, { name: 'valid', start: WINDOW.start });
  const before = snapshot(root);
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.runs.map(run => run.name)).toEqual(['valid']);
  expect(result.skipped).toEqual([]);
  expect(snapshot(root)).toEqual(before);
});

it('keeps malformed in-window and unknown or invalid starts as explicit gaps', async () => {
  const root = open();
  invalidRun(root, 'in-window', WINDOW.start, 'malformed');
  invalidRun(root, 'unknown', 'unknown', 'missing');
  invalidRun(root, 'invalid', '2026-02-30T01:00:00.123456Z', 'missing');
  writeRun(root, { name: 'good', start: WINDOW.start });
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.runs.map(run => run.name)).toEqual(['good']);
  expect(result.skipped.map(run => run.name)).toEqual(['in-window', 'invalid', 'unknown']);
});

it('keeps an undated header explicit even when its Summary is missing', async () => {
  const root = open();
  const file = invalidRun(root, 'undated', OLD, 'missing');
  writeRun(root, { name: 'undated', text: readFileSync(file, 'utf8').replace(/^Run: [^·]*· /m, '') });
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.runs).toEqual([]);
  expect(result.skipped).toEqual([expect.objectContaining({ name: 'undated', error: expect.stringContaining('missing Run header') })]);
});

it('uses millisecond-normalized Run:start membership at equivalent offset boundaries', async () => {
  const root = open();
  const starts = [
    ['before', '2026-10-24T20:46:58.014999+08:00'],
    ['start', '2026-10-24T04:46:58.015000-0800'],
    ['last', '2026-10-25T12:46:58.014999+00:00'],
    ['end', '2026-10-25T20:46:58.015000+08:00'],
  ];
  starts.forEach(([name, start]) => writeRun(root, { name, start }));
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.runs.map(run => run.name)).toEqual(['last', 'start']);
  expect(result.skipped).toEqual([]);
});

it('retains unbounded validation and a 30-day reader window with producer fractions', async () => {
  const root = open();
  invalidRun(root, 'invalid-old', OLD, 'missing');
  writeRun(root, { name: 'valid-old', start: OLD });
  writeRun(root, { name: 'too-old', start: '2026-09-24T12:46:58.014999Z' });
  const unbounded = await readRunsInWindow(root);
  expect(unbounded.runs.map(run => run.name)).toEqual(['too-old', 'valid-old']);
  expect(unbounded.skipped.map(run => run.name)).toEqual(['invalid-old']);
  const monthly = await readRunsInWindow(root, { start: '2026-09-25T12:46:58.015Z', end: WINDOW.end });
  expect(monthly.runs.map(run => run.name)).toEqual(['valid-old']);
  expect(summarizeRuns(monthly.runs).tc.total).toBe(13);
  expect(monthly.skipped.map(run => run.name)).toEqual(['invalid-old']);
});

it('rejects escaping result symlinks before reading even an older header', async () => {
  const root = open(), outside = open();
  const target = invalidRun(outside, 'outside', OLD, 'missing');
  const file = writeRun(root, { name: 'escaped', start: OLD });
  unlinkSync(file);
  symlinkSync(target, file);
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.runs).toEqual([]);
  expect(result.skipped).toEqual([expect.objectContaining({ name: 'escaped',
    error: expect.stringContaining('file resolves outside run folder') })]);
});
