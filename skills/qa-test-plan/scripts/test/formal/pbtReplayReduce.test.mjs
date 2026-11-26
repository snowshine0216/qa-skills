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
});
