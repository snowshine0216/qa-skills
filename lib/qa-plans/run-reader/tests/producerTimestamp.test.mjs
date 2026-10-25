import { afterEach, expect, it } from 'vitest';
import { readRunsInWindow, timestamp } from '../readRuns.mjs';
import { tempTree, writeRun } from './fixtures.mjs';

const trees = [];
afterEach(() => trees.splice(0).forEach(tree => tree.dispose()));
const open = () => { const tree = tempTree(); trees.push(tree); return tree.root; };
const WINDOW = { start: '2026-10-24T12:46:58.015Z', end: '2026-10-25T12:46:58.015Z' };

it('reads Python isoformat starts inside the window and excludes the actual older producer timestamps', async () => {
  const root = open();
  writeRun(root, { name: 'older-local', start: '2026-10-23T22:28:59.495829+08:00' });
  writeRun(root, { name: 'older-utc', start: '2026-10-24T01:31:30.690680+00:00' });
  writeRun(root, { name: 'in-window', start: '2026-10-24T22:28:59.495829+08:00' });
  const result = await readRunsInWindow(root, WINDOW);
  expect(result.skipped).toEqual([]);
  expect(result.runs.map(run => [run.name, run.startedAt])).toEqual([
    ['in-window', '2026-10-24T14:28:59.495Z'],
  ]);
});

it.each([
  ['2026-10-24T12:46:58Z', '2026-10-24T12:46:58.000Z'],
  ['2026-10-24T12:46:58.0Z', '2026-10-24T12:46:58.000Z'],
  ['2026-10-24T12:46:58.01Z', '2026-10-24T12:46:58.010Z'],
  ['2026-10-24T20:46:58.015829+08:00', '2026-10-24T12:46:58.015Z'],
  ['2026-10-24T04:46:58.015829-0800', '2026-10-24T12:46:58.015Z'],
  ['2026-10-24T12:46:58.015829123Z', '2026-10-24T12:46:58.015Z'],
])('normalizes variable fractions and equivalent offsets: %s', (start, expected) => {
  expect(new Date(timestamp(start)).toISOString()).toBe(expected);
});

it.each([
  '2026-02-30T12:46:58.015829Z', '2026-13-24T12:46:58.015829Z',
  '2026-10-24T24:00:00.000000Z', '2026-10-24T12:60:00.000000Z',
  '2026-10-24T12:46:60.000000Z', '2026-10-24T12:46:58.015829+24:00',
  '2026-10-24T12:46:58.015829+08:60', '2026-10-24T12:46:58.Z',
  '2026-10-24T12:46:58.015829Z extra',
])('rejects invalid calendar, clock, fraction or zone: %s', start => {
  expect(() => timestamp(start)).toThrow(/invalid run timestamp/);
});
