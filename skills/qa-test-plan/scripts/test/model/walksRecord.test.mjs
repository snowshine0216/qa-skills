import { describe, expect, it } from 'vitest';
import { arrowKey } from '../../lib/model/modelArrows.mjs';
import { walksRecord, walksSummary } from '../../lib/model/walksRecord.mjs';

const OPEN = { from: 'Report closed', step: 'you open the editor URL', to: 'Editor paused' };
const ADD = { from: 'Editor paused', step: 'you add an object', to: 'Editor paused, grid changed' };
const LOST = { from: 'Asked', step: 'you choose Save', to: 'Report closed' };
const nodes = new Map([
  ['s1', { vars: { ext: { setting: 'grid' } }, start: true }],
  ['s2', { vars: { ext: { setting: 'report' } }, start: true }],
  ['a', { vars: { ext: { setting: 'report' } }, start: false }],
]);
const step = (arrow, extra) => ({ from: 's2', to: 'a', action: 'YouX', step: arrow.step, state: arrow.to, key: arrowKey(arrow), ...extra });
const built = {
  walks: [{
    start: 's2', startState: 'Report closed', overLong: true,
    steps: [
      step(OPEN, { target: true, newArrow: true }),
      { from: 'a', to: 'a', action: 'YouHide', step: '[YouHide]', state: 'Editor paused', key: null, target: false, newArrow: false },
      step(ADD, { target: false, newArrow: true }),
    ],
  }],
  uncovered: [arrowKey(LOST)],
};
const cases = new Map([[arrowKey(OPEN), 'TC-17'], [arrowKey(LOST), 'TC-02, TC-05']]);
const record = walksRecord({
  at: '2026-11-25T00:00:00.000Z', module: 'XOnBase', target: 'cases', maxSteps: 12, graphStates: 3, nodes,
  targetKeys: new Set([arrowKey(OPEN), arrowKey(LOST)]), built, caseOf: key => cases.get(key) ?? null,
});

describe('walksRecord', () => {
  it('writes formal-walks/v1 with numbered walks, fixtures and cases', () => {
    expect(record).toEqual({
      schema: 'formal-walks/v1', at: '2026-11-25T00:00:00.000Z', module: 'XOnBase', target: 'cases', maxSteps: 12,
      graphStates: 3, targetArrows: 2, coveredArrows: 1,
      walks: [{
        id: 'W1', fixture: [{ path: 'ext.setting', value: '"report"' }], start: 'Report closed',
        steps: [
          { step: 'you open the editor URL', to: 'Editor paused', arrow: true, newArrow: true, case: 'TC-17' },
          { step: '[YouHide]', to: 'Editor paused', arrow: false, newArrow: false, case: null },
          { step: 'you add an object', to: 'Editor paused, grid changed', arrow: true, newArrow: true, case: null },
        ],
      }],
      uncovered: [LOST],
    });
  });
});

describe('walksSummary', () => {
  it('counts walks, steps, coverage and over-long walks for the one-line report', () => {
    expect(walksSummary(record, built, 1234)).toEqual({
      ok: false, module: 'XOnBase', target: 'cases', walks: 1, steps: 3, targetArrows: 2, coveredArrows: 1,
      uncovered: 1, overLong: ['W1'], maxSteps: 12, graphStates: 3, wallMs: 1234,
    });
  });
});
