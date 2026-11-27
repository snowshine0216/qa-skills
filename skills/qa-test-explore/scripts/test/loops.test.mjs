// X6: loop A (triage → known signatures), loop B (bounded tuning), loop C (improver manifest), the canary check.
import { describe, it, expect } from 'vitest';
import { parseVerdict, signatureFor, triageEntries, mergeSignatures } from '../lib/triage.mjs';
import { BOUNDS, DEFAULT_WEIGHTS, nextTuning, rollback } from '../lib/tuning.mjs';
import { buildImproveManifest, IMPROVER } from '../lib/improveManifest.mjs';
import { canaryVerdict } from '../lib/canary.mjs';

const record = { runId: 'R1', classes: [
  { id: 'INV_ASK:aa', property: 'INV_ASK', item: 'Close left (x) 3 [a]', run: 1, first: 5, known: null },
  { id: 'noConsoleErrors:bb', property: 'noConsoleErrors', item: 'boom', run: 1, first: 9, known: null },
] };

describe('loop A: triage', () => {
  it('parses <classId>=<verdict> and refuses an unknown verdict', () => {
    expect(parseVerdict('INV_ASK:aa=real')).toEqual({ classId: 'INV_ASK:aa', verdict: 'real' });
    expect(parseVerdict('INV_ASK:aa=maybe')).toEqual({ error: 'verdict must be real, noise, tool or lead: INV_ASK:aa=maybe' });
  });
  it('records each verdict with whether the scripted run had found it', () => {
    const e = triageEntries(record, [{ classId: 'INV_ASK:aa', verdict: 'real' }], { scripted: { 'INV_ASK:aa': 'new' }, ref: { 'INV_ASK:aa': 'BCIN-1' } });
    expect(e).toEqual([{ classId: 'INV_ASK:aa', property: 'INV_ASK', item: 'Close left (x) 3 [a]', verdict: 'real', scripted: 'new', ref: 'BCIN-1' }]);
  });
  it('refuses a class the run does not have', () => {
    expect(() => triageEntries(record, [{ classId: 'nope', verdict: 'noise' }], {})).toThrow(/no class nope/);
  });
  it('turns real into a product-wide defect and noise/tool into an environment signature; a lead into none', () => {
    const real = signatureFor({ classId: 'INV_ASK:aa', property: 'INV_ASK', item: 'Close left (x) 3 [a]', verdict: 'real', ref: 'BCIN-1' }, { runId: 'R1', date: '2026-11-27' });
    expect(real).toMatchObject({ scope: 'any', signature: { id: 'owner-real-INV_ASK-aa', property: 'INV_ASK', kind: 'defect', ref: 'BCIN-1' } });
    expect(new RegExp(real.signature.match).test('Close left (x) 3 [a]')).toBe(true);
    expect(new RegExp(real.signature.match).test('Close left (x) 3 [a] more')).toBe(false);
    expect(signatureFor({ classId: 'n:bb', property: 'noConsoleErrors', item: 'boom', verdict: 'noise', ref: null }, { runId: 'R1', date: 'd' }).scope).toBe('env');
    expect(signatureFor({ classId: 'n:bb', property: 'p', item: 'i', verdict: 'lead', ref: null }, { runId: 'R1', date: 'd' })).toBeNull();
  });
  it('merges without duplicating an id', () => {
    const s = { id: 'x', property: 'p', match: '^i$', kind: 'noise', ref: null, note: 'n' };
    expect(mergeSignatures([s], [s, { ...s, id: 'y' }]).map(x => x.id)).toEqual(['x', 'y']);
  });
});

describe('loop B: tuning', () => {
  const reach = { x: { offered: 400, clicked: 4 }, removeAll: { offered: 300, clicked: 120 }, addWanted: { offered: 5, clicked: 0 } };
  it('raises the weight of a control offered often but rarely clicked, within its bounds, and says why', () => {
    const { tuning, changes } = nextTuning({ weights: {}, history: [] }, reach);
    expect(tuning.weights.xReady).toBe(Math.round(DEFAULT_WEIGHTS.xReady * 1.25));
    expect(changes.find(c => c.knob === 'xReady').why).toMatch(/offered in 400 states, clicked 4/);
  });
  it('lowers a control that takes most feature clicks, and leaves a rarely offered one alone', () => {
    const { tuning } = nextTuning({ weights: {}, history: [] }, reach);
    expect(tuning.weights.removeAll).toBe(Math.round(DEFAULT_WEIGHTS.removeAll * 0.9));
    expect(tuning.weights.addWanted).toBeUndefined();
  });
  it('never leaves the bounds', () => {
    const high = { weights: { xReady: BOUNDS.xReady[1] }, history: [] };
    expect(nextTuning(high, reach).tuning.weights.xReady).toBe(BOUNDS.xReady[1]);
  });
  it('keeps the previous weights in its history so a change can be rolled back', () => {
    const one = nextTuning({ weights: {}, history: [] }, reach).tuning;
    expect(one.history).toEqual([{ weights: {} }]);
    expect(rollback(one)).toEqual({ weights: {}, history: [] });
    expect(rollback({ weights: {}, history: [] })).toBeNull();
  });
});

describe('loop C: the improver manifest', () => {
  it('asks the improver agent for proposals from the run input, with a resume line', () => {
    const m = buildImproveManifest({ runId: 'R1', exploreDir: '/m/output/qa-test-explore/K/R1' });
    expect(m.requests).toHaveLength(1);
    expect(m.requests[0].dispatch.agentName).toBe(IMPROVER);
    expect(m.requests[0].dispatch.args.output_file).toBe('/m/output/qa-test-explore/K/R1/improve/proposals.md');
    expect(m.requests[0].input).toBe('/m/output/qa-test-explore/K/R1/improve/input.json');
    expect(m.resume).toMatch(/explore\.mjs improve-resume \/m\/output\/qa-test-explore\/K\/R1/);
    expect(m.requests[0].dispatch.args.task).toMatch(/never change the safety fence/i);
  });
});

describe('the check of the checks', () => {
  it('passes only when the grid-mode able-to-fail run breaks both planted rules', () => {
    expect(canaryVerdict([{ property: 'INV_GONE_STAYS_GONE' }, { property: 'INV_RFR_RESETS_UNDO' }])).toEqual({ pass: true, missing: [] });
    expect(canaryVerdict([{ property: 'INV_GONE_STAYS_GONE' }])).toEqual({ pass: false, missing: ['INV_RFR_RESETS_UNDO'] });
  });
});
