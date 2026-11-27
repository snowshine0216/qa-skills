import { describe, it, expect } from 'vitest';
import { childNodeFlags, freshStartUrl, labelOf, replayCommand, replayOutcome, sessionWindows } from '../lib/replayArgs.mjs';

const PRE = 'https://h/MicroStrategyLibrary/app/config/6B59ABCDB05047AB8692F7C756A46ADA/B7CA92F04B9FAE8D941C3E9B7E0CD754/';
const COPY = 'C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1C1';
const NEW = 'D2D2D2D2D2D2D2D2D2D2D2D2D2D2D2D2';

describe('freshStartUrl', () => {
  it('points the start URL at the fresh copy', () => {
    expect(freshStartUrl(`${PRE}${COPY}/K53--K46/edit`, NEW)).toBe(`${PRE}${NEW}/K53--K46/edit`);
  });
});

describe('replayCommand', () => {
  it('gates one class with --reduce from a fresh copy of the original per session, with no account-wide sweep', () => {
    const c = replayCommand({ script: '/r/replay-window.mjs', trace: '/o/run-1/trace.json', property: 'INV_ASK', at: 412, start: `${PRE}${COPY}/K53--K46/edit`,
      out: '/o/replay-1', allow: PRE, sourceId: 'A'.repeat(32), folderId: 'F'.repeat(32), prefix: 'XPL_r_c1', profileRoot: '/o/profiles/replay', projectId: 'B7CA92F04B9FAE8D941C3E9B7E0CD754' });
    expect(c).toEqual(['/r/replay-window.mjs', '/o/run-1/trace.json', 'INV_ASK', '--start', `${PRE}${COPY}/K53--K46/edit`, '--out', '/o/replay-1',
      '--at', '412', '--reduce', '--allow-url', PRE, '--profile-root', '/o/profiles/replay', '--no-sweep',
      '--fresh-copy', 'A'.repeat(32), '--copy-folder', 'F'.repeat(32), '--copy-prefix', 'XPL_r_c1', '--project', 'B7CA92F04B9FAE8D941C3E9B7E0CD754']);
  });
});

describe('sessionWindows', () => {
  it('reads each replay session login window from reduce-sessions.jsonl lines', () => {
    const lines = ['{"n":1,"login":{"start":1000,"end":5000}}', 'not json', '{"n":2}', '{"n":3,"login":{"start":9000,"end":12000}}'];
    expect(sessionWindows(lines)).toEqual([{ start: 1000, end: 5000 }, { start: 9000, end: 12000 }]);
  });
});

describe('labelOf', () => {
  it('takes a known label from reduce.json, otherwise INCONCLUSIVE', () => {
    expect(labelOf({ label: 'CONFIRMED (auto-reduced)' })).toBe('CONFIRMED (auto-reduced)');
    expect(labelOf({ label: 'NOT_CONFIRMED (window)' })).toBe('NOT_CONFIRMED (window)');
    expect(labelOf({ label: 'something else' })).toBe('INCONCLUSIVE');
    expect(labelOf(null)).toBe('INCONCLUSIVE');
  });
});

describe('replayOutcome (review F3)', () => {
  it('a replay stopped at its time limit is INCONCLUSIVE with the reason, whatever reduce.json says', () => {
    expect(replayOutcome({ reduce: { label: 'CONFIRMED (auto-reduced)' }, timedOut: true, timeoutMinutes: 42 }))
      .toEqual({ label: 'INCONCLUSIVE', reason: 'live cap: replay stopped at its 42 min limit' });
  });
  it('otherwise the reduce.json label, with no reason', () => {
    expect(replayOutcome({ reduce: { label: 'NOT_CONFIRMED (window)' }, timedOut: false, timeoutMinutes: 42 })).toEqual({ label: 'NOT_CONFIRMED (window)', reason: null });
    expect(replayOutcome({ reduce: null, timedOut: false, timeoutMinutes: 42 })).toEqual({ label: 'INCONCLUSIVE', reason: 'no reduce.json label' });
  });
  // X9 attempt 3: the child died at its first HTTPS call and the reason said only "no reduce.json label".
  it('a child that exits non-zero without a label names its exit code and last output line', () => {
    expect(replayOutcome({ reduce: null, timedOut: false, timeoutMinutes: 42, exitCode: 1, lastLine: 'TypeError: fetch failed' }))
      .toEqual({ label: 'INCONCLUSIVE', reason: 'replay exit 1: TypeError: fetch failed (see replay.log)' });
    expect(replayOutcome({ reduce: null, timedOut: false, timeoutMinutes: 42, exitCode: 2, lastLine: '' }))
      .toEqual({ label: 'INCONCLUSIVE', reason: 'replay exit 2 (see replay.log)' });
  });
});

// X9 attempt 3: the replay child ran without the parent's --use-system-ca, so its first REST login failed on
// SELF_SIGNED_CERT_IN_CHAIN. The child trusts what the parent trusts; nothing else of the parent's argv goes along.
describe('childNodeFlags', () => {
  it('keeps --use-system-ca and drops every other node flag', () => {
    expect(childNodeFlags(['--inspect', '--use-system-ca', '--max-old-space-size=4096'])).toEqual(['--use-system-ca']);
    expect(childNodeFlags([])).toEqual([]);
  });
});
