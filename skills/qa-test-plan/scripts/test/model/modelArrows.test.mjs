import { describe, expect, it } from 'vitest';
import { arrowOf, baseActionNames, modelArrows } from '../../lib/model/modelArrows.mjs';

// States: the base sees only "where"; the feature view adds the dialog.
const vars = {
  1: { where: 'live', dialog: false },
  2: { where: 'live', dialog: true },
  3: { where: 'paused', dialog: false },
  4: { where: 'paused', dialog: true },
};
const baseState = v => `Editor ${v.where}`;
const featureState = v => baseState(v) + (v.dialog ? ', dialog open' : '');
const STEPS = { YouOpen: 'you open the dialog', YouClose: 'you close the dialog', YouPause: 'you pause', YouHide: 'hidden' };
const featureStep = action => (action === 'YouHide' ? null : STEPS[action]);
const isBaseAction = action => action === 'YouPause';
const arrows = edges => modelArrows({ edges, varsOf: id => vars[id], featureState, baseState, featureStep, isBaseAction });

describe('modelArrows', () => {
  it('keeps feature steps and base steps that touch a feature state', () => {
    expect(arrows([
      { from: '1', to: '2', action: 'YouOpen' },
      { from: '2', to: '4', action: 'YouPause' },
      { from: '1', to: '3', action: 'YouPause' },
    ])).toEqual([
      { from: 'Editor live', step: 'you open the dialog', to: 'Editor live, dialog open' },
      { from: 'Editor live, dialog open', step: 'you pause', to: 'Editor paused, dialog open' },
    ]);
  });

  it('drops hidden steps and steps that stay in one state, and merges repeats', () => {
    expect(arrows([
      { from: '1', to: '2', action: 'YouHide' },
      { from: '2', to: '2', action: 'YouOpen' },
      { from: '3', to: '4', action: 'YouOpen' },
      { from: '3', to: '4', action: 'YouOpen' },
    ])).toEqual([{ from: 'Editor paused', step: 'you open the dialog', to: 'Editor paused, dialog open' }]);
  });

  it('sorts by from, step, to', () => {
    const out = arrows([
      { from: '3', to: '4', action: 'YouOpen' },
      { from: '2', to: '1', action: 'YouClose' },
      { from: '1', to: '2', action: 'YouOpen' },
    ]);
    expect(out.map(a => a.from)).toEqual(['Editor live', 'Editor live, dialog open', 'Editor paused']);
  });
});

describe('arrowOf', () => {
  const views = { varsOf: id => vars[id], featureState, baseState, featureStep, isBaseAction };

  it('classifies one concrete step with the rule modelArrows uses', () => {
    expect(arrowOf({ from: '1', to: '2', action: 'YouOpen' }, views))
      .toEqual({ from: 'Editor live', step: 'you open the dialog', to: 'Editor live, dialog open' });
  });

  it('is null for a hidden step, a step within one state and a base step outside the feature', () => {
    expect(arrowOf({ from: '1', to: '2', action: 'YouHide' }, views)).toBeNull();
    expect(arrowOf({ from: '2', to: '2', action: 'YouOpen' }, views)).toBeNull();
    expect(arrowOf({ from: '1', to: '3', action: 'YouPause' }, views)).toBeNull();
  });
});

describe('baseActionNames', () => {
  it('reads the actions BaseNext lists', () => {
    const tla = [
      'Other == YouNot',
      'BaseNext ==',
      '  \\/ YouOpenReport \\/ YouSave',
      '  \\/ YourSessionTimesOut',
      '',
      'BaseSpec == Init /\\ [][BaseNext]_allVars',
    ].join('\n');
    expect(baseActionNames(tla)).toEqual(['YouOpenReport', 'YouSave', 'YourSessionTimesOut']);
  });

  it('reads a first disjunct written without a leading \\/ and skips comments', () => {
    const tla = [
      'BaseNext == YouOpenReport \\/ YouSave  \\* trailing \\/ NotAnAction',
      '\\* a comment at column 0 \\/ AlsoNot',
      '  \\/ YouClose (* \\/ Old *)',
      '',
      'Spec == Init',
    ].join('\n');
    expect(baseActionNames(tla)).toEqual(['YouOpenReport', 'YouSave', 'YouClose']);
  });

  it('fails when BaseNext is missing', () => {
    expect(() => baseActionNames('Next == YouSave')).toThrow(/BaseNext/);
  });
});
