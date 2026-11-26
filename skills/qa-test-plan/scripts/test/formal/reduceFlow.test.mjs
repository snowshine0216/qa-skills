// reduceFlow: the automatic reduction of a replay window (pre-pass, base, ddmin) and its gate and control, driven by
// an injected session runner. A fake oracle stands in for the live sessions (the only I/O seam).
import { describe, expect, it } from 'vitest';
import { gateReduction, reduceWindow } from '../../lib/formal/reduceFlow.mjs';

const x = (index, name) => ({ index, type: 'chipX', name });
const close = index => ({ index, type: 'click', fingerprint: { tag: 'div', role: 'button', accessibleName: 'Close' } });
// Window: 0 pause, 1 x Region, 2 click with no fingerprint, 3 seam, 4 x Year, 5 x Cost, 6 Close.
const plan = {
  oracle: { kind: 'askMissing' },
  steps: [{ index: 10, type: 'pause', ms: 400 }, x(11, 'Region'), { index: 12, type: 'click', fingerprint: {} },
    { index: 13, type: 'seam', kind: 'failTemplateUpdate', mode: 'network' }, x(14, 'Year'), x(15, 'Cost'), close(16)],
};
const has = (steps, ...indexes) => indexes.every(i => steps.some(s => s.index === i));
const session = reproduced => ({ valid: true, reproduced });
// Reproduces when the seam, x Year and the Close are all replayed.
const needsSeamYearClose = async steps => session(has(steps, 13, 14, 16));

describe('reduceWindow', () => {
  it('verifies the pre-pass with one replay, then ddmin reduces it to a 1-minimal subsequence of the window', async () => {
    const r = await reduceWindow({ plan, budget: 30, test: needsSeamYearClose });
    expect(r.prePass.dropped.map(d => d.position)).toEqual([0, 2]);
    expect(r.candidates[0]).toMatchObject({ phase: 'pre-pass', positions: [1, 3, 4, 5, 6], result: 'reproduced' });
    expect(r.base).toEqual({ phase: 'pre-pass', positions: [1, 3, 4, 5, 6] });
    expect(r.final).toEqual({ positions: [3, 4, 6], stateIndexes: [13, 14, 16] });
    expect(r.ddmin).toMatchObject({ oneMinimal: true, budgetExhausted: false });
    expect(r.candidates.slice(1).every(c => c.phase === 'ddmin')).toBe(true);
    expect(r).toMatchObject({ status: 'reduced', reduced: true });
    expect(r.trigger).toMatchObject({ positions: [3, 4], stateIndexes: [13, 14] });
    expect(r.control).toEqual({ positions: [6], stateIndexes: [16] });
  });

  it('falls back to the whole window when the pre-pass does not reproduce', async () => {
    const needsPause = async steps => session(has(steps, 10, 14));
    const r = await reduceWindow({ plan, budget: 30, test: needsPause });
    expect(r.candidates.slice(0, 2).map(c => [c.phase, c.result])).toEqual([['pre-pass', 'not reproduced'], ['window', 'reproduced']]);
    expect(r.base.phase).toBe('window');
    expect(r.final.stateIndexes).toEqual([10, 13, 14]);
  });

  it('stops with no reduction when neither the pre-pass nor the window reproduces', async () => {
    const r = await reduceWindow({ plan, budget: 30, test: async () => session(false) });
    expect(r).toMatchObject({ status: 'base did not reproduce', reduced: false, base: null, ddmin: null });
    expect(r.final.positions).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(r.candidates).toHaveLength(2);
    // Should the 3-session gate still confirm the window, its control drops the last step that is not the oracle's
    // own action (necessity untested).
    expect(r.trigger).toMatchObject({ stateIndexes: [15], rule: 'last step that is not the oracle\'s own action (necessity not tested)' });
    expect(r.control.stateIndexes).toEqual([10, 11, 12, 13, 14, 16]);
  });

  it('retries an invalid session (never a pass or fail) and does not count it against the budget', async () => {
    let calls = 0;
    const flaky = async steps => { calls += 1; return calls % 2 === 1 ? { valid: false, invalidReason: 'session cap' } : needsSeamYearClose(steps); };
    const r = await reduceWindow({ plan, budget: 30, test: flaky });
    expect(r.candidates[0].sessions).toHaveLength(2);
    expect(r.candidates[0].result).toBe('reproduced');
    expect(r.final.stateIndexes).toEqual([13, 14, 16]);
    expect(r.sessions).toEqual({ valid: r.candidates.length, invalid: r.candidates.length });
  });

  it('gives up on a candidate after the invalid-retry cap and reports it', async () => {
    const r = await reduceWindow({ plan, budget: 30, maxInvalid: 2, test: async () => ({ valid: false, invalidReason: 'login failed' }) });
    expect(r.status).toBe('invalid sessions');
    expect(r.candidates[0].sessions).toHaveLength(3);
    expect(r.reduced).toBe(false);
  });

  it('when ddmin stops on invalid sessions, keeps the smallest reproducing candidate so far (not the base)', async () => {
    let valid = 0;
    // Valid and faithful for the base and the first ddmin candidates, then the host fails every session.
    const failing = async steps => { if (valid >= 8) return { valid: false, invalidReason: 'editor did not load' }; valid += 1; return needsSeamYearClose(steps); };
    const r = await reduceWindow({ plan, budget: 30, maxInvalid: 1, test: failing });
    expect(r.status).toBe('invalid sessions');
    const reproducing = r.candidates.filter(c => c.phase === 'ddmin' && c.result === 'reproduced');
    expect(reproducing.length).toBeGreaterThan(0);
    const smallest = reproducing.reduce((a, b) => (b.positions.length < a.positions.length ? b : a));
    expect(r.final.positions).toEqual(smallest.positions);
    expect(r.final.positions.length).toBeLessThan(r.base.positions.length);
    expect(r.ddmin).toMatchObject({ oneMinimal: false, budgetExhausted: false, stoppedBy: 'invalid sessions' });
    expect(r.reduced).toBe(true);
  });

  it('stops at the session budget (base included) with a partial result, not 1-minimal', async () => {
    const r = await reduceWindow({ plan, budget: 2, test: needsSeamYearClose });
    expect(r.sessions.valid).toBe(2);
    expect(r.ddmin).toMatchObject({ oneMinimal: false, budgetExhausted: true });
  });

  it('does not replay a window of a single unit before the gate (nothing to reduce)', async () => {
    const one = { oracle: plan.oracle, steps: [close(5)] };
    const r = await reduceWindow({ plan: one, budget: 30, test: async () => { throw new Error('no session expected'); } });
    expect(r).toMatchObject({ status: 'nothing to reduce', reduced: false, final: { positions: [0], stateIndexes: [5] } });
  });
});

describe('gateReduction', () => {
  const gateWith = verdicts => async (steps, phase) => ({ verdict: verdicts[phase], sessions: [], steps: steps.map(s => s.index) });

  it('gates the final subsequence and its control (final minus the trigger) and labels the evidence', async () => {
    const reduction = await reduceWindow({ plan, budget: 30, test: needsSeamYearClose });
    const g = await gateReduction({ plan, reduction, gate: gateWith({ gate: 'CONFIRMED', control: 'NOT_CONFIRMED' }) });
    expect(g.gate).toMatchObject({ verdict: 'CONFIRMED', steps: [13, 14, 16] });
    expect(g.control).toMatchObject({ verdict: 'NOT_CONFIRMED', steps: [16] });
    expect(g).toMatchObject({ label: 'CONFIRMED (auto-reduced)', controlHolds: true });
  });

  it('skips the control when the gate does not confirm, and labels an unreduced window as such', async () => {
    const reduction = await reduceWindow({ plan, budget: 30, test: async () => session(false) });
    const g = await gateReduction({ plan, reduction, gate: gateWith({ gate: 'NOT_CONFIRMED' }) });
    expect(g).toMatchObject({ label: 'NOT_CONFIRMED (window)', control: { skipped: 'the gate did not confirm' }, controlHolds: null });
    const hand = await gateReduction({ plan, reduction, gate: gateWith({ gate: 'NOT_CONFIRMED' }), handWindow: true });
    expect(hand.label).toBe('NOT_CONFIRMED (hand window)');
  });
});
