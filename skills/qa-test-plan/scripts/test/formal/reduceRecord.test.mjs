// reduceRecord: the control's trigger step (from ddmin's necessity results) and the evidence labels.
import { describe, expect, it } from 'vitest';
import { notRecorded, oracleActs, reductionLabel, triggerUnit } from '../../lib/formal/reduceRecord.mjs';

describe('notRecorded', () => {
  const recorded = i => ({ index: i, metadata: { state: { url: 'https://h/edit', resources: { dom_nodes: 1 } } } });
  const handMade = i => ({ index: i, metadata: { state: { url: 'u' } } });

  it('lists the window states with no browser resources: a hand-built trace, not a recorded Bombadil run', () => {
    expect(notRecorded([recorded(0), recorded(1), recorded(2)], 1, 2)).toEqual([]);
    expect(notRecorded([recorded(0), handMade(1), recorded(2)], 1, 2)).toEqual([1]);
  });
});

const x = (index, name) => ({ index, type: 'chipX', name });
const ok = index => ({ index, type: 'click', fingerprint: { tag: 'button', textContent: 'OK' } });
const close = index => ({ index, type: 'click', fingerprint: { tag: 'div', role: 'button', accessibleName: 'Close' } });
const seam = index => ({ index, type: 'seam', kind: 'failTemplateUpdate', mode: 'network' });

describe('oracleActs', () => {
  it('names the step whose effect the oracle reads: the Close for INV_ASK, the x on the named chip otherwise', () => {
    expect(oracleActs({ kind: 'askMissing' }, close(1))).toBe(true);
    expect(oracleActs({ kind: 'askMissing' }, ok(1))).toBe(false);
    expect(oracleActs({ kind: 'clickDropped', name: 'Year' }, x(1, 'Year'))).toBe(true);
    expect(oracleActs({ kind: 'clickDropped', name: 'Year' }, { index: 1, type: 'hoverClick', kind: 'x', name: 'Year' })).toBe(true);
    expect(oracleActs({ kind: 'clickDropped', name: 'Year' }, x(1, 'Region'))).toBe(false);
    expect(oracleActs({ kind: 'goneStaysGone', objects: [{ name: 'Year', via: 'x' }] }, x(1, 'Year'))).toBe(true);
    expect(oracleActs({ kind: 'undoArmed', objects: ['DMCost111'] }, x(1, 'DMCost111'))).toBe(true);
    expect(oracleActs({ kind: 'errorDialog', text: 'Server Error' }, x(1, 'Cost'))).toBe(false);
  });
});

describe('triggerUnit', () => {
  // Window positions 0..4: x Region, x Cost, OK, Close (+ a seam unit for the 10888 shape below).
  const steps = [x(1, 'Region'), x(2, 'Cost'), ok(3), close(4)];
  const units = [[0], [1], [2], [3]];
  const oracle = { kind: 'askMissing' };
  const tested = removed => ({ units: [0, 1, 2, 3].filter(u => u !== removed), reproduced: false });

  it('takes the last necessary step that is not the oracle\'s own action (1-minimal: every step was shown necessary)', () => {
    const history = [0, 1, 2, 3].map(tested);
    expect(triggerUnit({ final: [0, 1, 2, 3], history, units, steps, oracle })).toEqual({
      unit: 2, positions: [2], stateIndexes: [3], rule: 'last necessary step that is not the oracle\'s own action',
    });
  });

  it('skips a step whose removal still reproduced (not necessary) and one whose removal was never tested', () => {
    const history = [tested(0), tested(1), { units: [0, 1, 3], reproduced: true }, tested(3)];
    expect(triggerUnit({ final: [0, 1, 2, 3], history, units, steps, oracle }).unit).toBe(1);
    expect(triggerUnit({ final: [0, 1, 2, 3], history: [tested(0)], units, steps, oracle }).unit).toBe(0);
  });

  it('falls back to the last step not acted on by the oracle when no necessity was tested (budget), and says so', () => {
    expect(triggerUnit({ final: [0, 1, 2, 3], history: [], units, steps, oracle })).toMatchObject({ unit: 2, rule: 'last step that is not the oracle\'s own action (necessity not tested)' });
  });

  it('drops a seam with its action: the trigger unit carries both', () => {
    const s = [seam(1), x(2, 'Year'), close(3)];
    const r = triggerUnit({ final: [0, 1], history: [{ units: [1], reproduced: false }, { units: [0], reproduced: false }], units: [[0, 1], [2]], steps: s, oracle });
    expect(r).toMatchObject({ unit: 0, positions: [0, 1], stateIndexes: [1, 2] });
  });

  it('returns null for an empty subsequence and the oracle\'s own action when it is the only step', () => {
    expect(triggerUnit({ final: [], history: [], units, steps, oracle })).toBeNull();
    expect(triggerUnit({ final: [3], history: [], units, steps, oracle })).toMatchObject({ unit: 3, rule: 'the only step (the oracle\'s own action)' });
  });
});

describe('reductionLabel', () => {
  it('labels the evidence: the run window, an automatic reduction, or a hand-chosen window end', () => {
    expect(reductionLabel('CONFIRMED', { reduced: false })).toBe('CONFIRMED (window)');
    expect(reductionLabel('CONFIRMED', { reduced: true })).toBe('CONFIRMED (auto-reduced)');
    expect(reductionLabel('NOT_CONFIRMED', { reduced: false, handWindow: true })).toBe('NOT_CONFIRMED (hand window)');
  });
});
