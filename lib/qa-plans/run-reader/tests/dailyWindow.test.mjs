import { readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { expect, it } from 'vitest';
import { request, space } from '../../../../skills/qa-progress/scripts/test/daily/fixtures/space.mjs';
import { dailyProcess } from '../../../../skills/qa-progress/scripts/test/daily/fixtures/cli.mjs';
import { snapshot, tempTree, writeRun } from './fixtures.mjs';

const NOW = '2026-10-25T12:46:58.015Z';
const START = '2026-10-24T12:46:58.015000+00:00';
const feature = report => report.streams.find(stream => stream.id === 'feature-testing');
const collect = (s, root) => dailyProcess(s, request({ now: NOW, sources: [{ sourceId: 'qa-plans' }] }),
  { schema: 'qa-progress-source-package/v1' }, { QA_PLANS_ROOT: root });

function invalidRun(root, start, variant = 'malformed') {
  const file = writeRun(root, { name: 'invalid-summary', start });
  const text = readFileSync(file, 'utf8');
  const broken = variant === 'missing' ? text.replace(/## Summary[\s\S]*?(?=## Results)/, '')
    : text.replace('| **All** | 9 |', '| **All** | invalid |');
  return writeRun(root, { name: 'invalid-summary', text: broken });
}

it.each([
  ['2026-10-24T12:46:58.014999Z', 0],
  [START, 12],
  ['2026-10-25T12:46:58.014999+00:00', 12],
  ['2026-10-25T12:46:58.015000Z', 0],
  ['2026-10-24T20:46:58.014999+0800', 0],
  ['2026-10-24T04:46:58.015000-08:00', 12],
  ['2026-10-25T20:46:58.014999+08:00', 12],
  ['2026-10-25T04:46:58.015000-0800', 0],
])('public daily CLI admits Python fractions at millisecond-normalized boundaries: %s', (start, handled) => {
  const s = space(), tree = tempTree();
  try {
    writeRun(tree.root, { start, state: '**paused: fixture wait**' });
    const before = snapshot(tree.root);
    const { report } = collect(s, tree.root);
    expect(feature(report)).toMatchObject({ state: 'complete', handled, succeeded: handled ? 9 : 0,
      failed: handled ? 2 : 0, blocked: handled ? 1 : 0, inProgress: handled ? 1 : 0 });
    expect(report.gaps.filter(gap => gap.sourceId === 'qa-plans')).toEqual([]);
    expect(snapshot(tree.root)).toEqual(before);
  } finally { tree.dispose(); s.cleanup(); }
});

it('public daily CLI excludes the actual older producer starts without false partial health', () => {
  const s = space(), tree = tempTree();
  try {
    writeRun(tree.root, { name: 'local-old', start: '2026-10-23T22:28:59.495829+08:00' });
    writeRun(tree.root, { name: 'utc-old', start: '2026-10-24T01:31:30.690680+00:00' });
    const { report } = collect(s, tree.root);
    expect(report.sources.find(source => source.id === 'qa-plans').state).toBe('complete');
    expect(feature(report)).toMatchObject({ state: 'complete', handled: 0, succeeded: 0, failed: 0, blocked: 0 });
  } finally { tree.dispose(); s.cleanup(); }
});

it.each(['missing', 'malformed'])('public daily CLI excludes an older %s Summary before quality validation', variant => {
  const s = space(), tree = tempTree();
  try {
    invalidRun(tree.root, '2026-10-24T01:31:30.690680+00:00', variant);
    writeRun(tree.root, { name: 'valid', start: START });
    const { report } = collect(s, tree.root);
    expect(feature(report)).toMatchObject({ state: 'complete', handled: 12, succeeded: 9, failed: 2, blocked: 1 });
    expect(report.gaps.filter(gap => gap.sourceId === 'qa-plans')).toEqual([]);
  } finally { tree.dispose(); s.cleanup(); }
});

it.each([START, 'unknown', '2026-02-30T01:00:00.123456Z'])('public daily CLI keeps undecidable or in-window malformed input partial: %s', start => {
  const s = space(), tree = tempTree();
  try {
    invalidRun(tree.root, start);
    const { report } = collect(s, tree.root);
    expect(feature(report)).toMatchObject({ state: 'partial', handled: null, succeeded: null, failed: null, blocked: null });
    expect(report.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'run-malformed' }));
  } finally { tree.dispose(); s.cleanup(); }
});

it('public daily CLI preserves the safe-read refusal for an escaping older results symlink', () => {
  const s = space(), tree = tempTree(), outside = tempTree();
  try {
    const target = writeRun(outside.root, { start: '2026-10-23T22:28:59.495829+08:00' });
    const file = writeRun(tree.root, { start: START });
    unlinkSync(file);
    symlinkSync(target, file);
    const { report } = collect(s, tree.root);
    expect(feature(report)).toMatchObject({ state: 'partial', handled: null });
    expect(report.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'run-malformed' }));
  } finally { tree.dispose(); outside.dispose(); s.cleanup(); }
});
