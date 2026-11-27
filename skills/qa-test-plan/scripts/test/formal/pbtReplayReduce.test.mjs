// pbt/replay-reduce.mjs: the live side of --reduce with a stand-in session runner (the browser session is the only
// boundary replaced); reduce.json and reduce-sessions.jsonl go to a real temp dir.
import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reduceLive } from '../../../../../docs/plans/2026-11-25-formal-integration/pbt/replay-reduce.mjs';

const plan = {
  property: 'INV_ASK', onset: 9, anchor: 8, from: 4, to: 8, window: 16, carriedSeam: null, oracle: { kind: 'askMissing', text: 'no save question' },
  steps: [{ index: 4, type: 'pause', ms: 300 }, { index: 5, type: 'chipX', name: 'Region' }, { index: 6, type: 'chipX', name: 'Cost' },
    { index: 7, type: 'click', fingerprint: { tag: 'button', textContent: 'OK' } }, { index: 8, type: 'click', fingerprint: { tag: 'div', accessibleName: 'Close' } }],
};
// Reproduces when x Cost and Close are replayed; the control (without x Cost) does not.
const runner = {
  start: 'https://h/app/P/R/K53--K46/edit', allowUrl: 'https://h/app/P/R',
  run: async p => ({ at: 't', valid: true, reproduced: [6, 8].every(i => p.steps.some(s => s.index === i)), note: 'n', steps: [] }),
};

describe('reduceLive', () => {
  it('reduces, gates and controls through the runner, and writes reduce.json and every session', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const out = mkdtempSync(join(tmpdir(), 'reduce-live-'));
    await reduceLive({ trace: '/t/trace.json', plan, opts: { out, runs: 3, paceMs: 3000, reduceBudget: 30 }, runner });
    const record = JSON.parse(readFileSync(join(out, 'reduce.json'), 'utf8'));
    expect(record).toMatchObject({ schema: 'formal-reduce/v1', property: 'INV_ASK', handWindow: false, label: 'CONFIRMED (auto-reduced)', controlHolds: true });
    expect(record.reduction.final.stateIndexes).toEqual([6, 8]);
    expect(record.gate.stateIndexes).toEqual([6, 8]);
    expect(record.control.stateIndexes).toEqual([8]);
    const lines = readFileSync(join(out, 'reduce-sessions.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    expect(lines).toHaveLength(record.reduction.sessions.valid + 6);
    expect(lines.filter(l => l.phase === 'control')).toHaveLength(3);
    vi.restoreAllMocks();
  });

  it('asks the runner to sweep the lane after an invalid session and after every 10 sessions', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const out = mkdtempSync(join(tmpdir(), 'reduce-sweep-'));
    const calls = [];
    let n = 0;
    const sweeping = {
      ...runner,
      run: async p => { n += 1; calls.push('session'); return n === 2 ? { at: 't', valid: false, invalidReason: 'editor did not load', reproduced: false, note: 'n' } : runner.run(p); },
      sweep: async why => { calls.push(`sweep: ${why}`); return 'closed 4 -> 0'; },
    };
    await reduceLive({ trace: '/t/trace.json', plan, opts: { out, runs: 3, paceMs: 3000, reduceBudget: 30 }, runner: sweeping });
    expect(calls[2]).toBe('sweep: after an invalid session');
    const sessionsBefore = k => calls.slice(0, k).filter(c => c === 'session').length;
    const periodic = calls.map((c, k) => [c, k]).filter(([c]) => c === 'sweep: every 10 sessions').map(([, k]) => sessionsBefore(k));
    expect(periodic.length).toBeGreaterThan(0);
    expect(periodic.every(s => s % 10 === 0)).toBe(true);
    vi.restoreAllMocks();
  });

  it('runs without a sweep when the runner has none', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const out = mkdtempSync(join(tmpdir(), 'reduce-nosweep-'));
    let n = 0;
    const flaky = { ...runner, run: async p => { n += 1; return n === 1 ? { at: 't', valid: false, invalidReason: 'login failed', reproduced: false, note: 'n' } : runner.run(p); } };
    await reduceLive({ trace: '/t/trace.json', plan, opts: { out, runs: 3, paceMs: 3000, reduceBudget: 30 }, runner: flaky });
    expect(JSON.parse(readFileSync(join(out, 'reduce.json'), 'utf8')).label).toBe('CONFIRMED (auto-reduced)');
    vi.restoreAllMocks();
  });
});
