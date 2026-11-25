import { describe, expect, it } from 'vitest';
import {
  cfgPins, combinations, switchDefaults, withConstants, withDeadlockOff, withInvariants,
} from '../../lib/model/sweepCfg.mjs';

const CFG = [
  'SPECIFICATION Spec',
  'CONSTANT MaxVer = 3',
  'CONSTANT Q4Switch = TRUE',
  'CONSTANTS',
  '  Q5Switch = FALSE',
  '\tExtInit <- XExtInit',
  'INVARIANT TypeOK',
  'INVARIANT INV_A',
  'INVARIANTS',
  '  REACH_X',
  'CHECK_DEADLOCK TRUE',
].join('\n');

const sw = (id, name) => ({ id, name, question: `${id}?`, inference: 'yes', alternative: 'no' });

describe('cfgPins', () => {
  it('reads every CONSTANT value, on one line or in a block', () => {
    expect(cfgPins(CFG)).toEqual({ MaxVer: '3', Q4Switch: 'TRUE', Q5Switch: 'FALSE', ExtInit: '<- XExtInit' });
  });
});

describe('switchDefaults', () => {
  it('takes each switch default from its cfg pin', () => {
    expect(switchDefaults([sw('Q4', 'Q4Switch'), sw('Q5', 'Q5Switch')], CFG))
      .toEqual({ defaults: { Q4Switch: true, Q5Switch: false }, problems: [] });
  });

  it('reports a switch the cfg does not pin to TRUE or FALSE', () => {
    expect(switchDefaults([sw('Q6', 'Missing'), sw('Q7', 'MaxVer')], CFG).problems).toEqual([
      'the cfg must pin CONSTANT Missing = TRUE or FALSE (SWITCH Q6)',
      'the cfg must pin CONSTANT MaxVer = TRUE or FALSE (SWITCH Q7)',
    ]);
  });
});

describe('combinations', () => {
  const switches = [sw('Q4', 'A'), sw('Q5', 'B'), sw('Q6', 'C')];
  const defaults = { A: true, B: false, C: true };

  it('starts with the default combination, then flips the selected switches in binary order', () => {
    expect(combinations(switches, defaults, ['Q4', 'Q6'])).toEqual([
      { A: true, B: false, C: true },
      { A: false, B: false, C: true },
      { A: true, B: false, C: false },
      { A: false, B: false, C: false },
    ]);
  });

  it('varies every switch when none is selected', () => {
    expect(combinations(switches, defaults, null)).toHaveLength(8);
  });
});

describe('withConstants', () => {
  it('replaces the switch lines, in a CONSTANT line or a block, and keeps the rest', () => {
    expect(withConstants(CFG, { Q4Switch: false, Q5Switch: true })).toBe([
      'SPECIFICATION Spec',
      'CONSTANT MaxVer = 3',
      'CONSTANTS',
      '\tExtInit <- XExtInit',
      'INVARIANT TypeOK',
      'INVARIANT INV_A',
      'INVARIANTS',
      '  REACH_X',
      'CHECK_DEADLOCK TRUE',
      'CONSTANT Q4Switch = FALSE',
      'CONSTANT Q5Switch = TRUE',
      '',
    ].join('\n'));
  });
});

describe('withInvariants', () => {
  it('keeps only the named invariants, one INVARIANT line each', () => {
    expect(withInvariants(CFG, ['TypeOK', 'REACH_X'])).toBe([
      'SPECIFICATION Spec',
      'CONSTANT MaxVer = 3',
      'CONSTANT Q4Switch = TRUE',
      'CONSTANTS',
      '  Q5Switch = FALSE',
      '\tExtInit <- XExtInit',
      'CHECK_DEADLOCK TRUE',
      'INVARIANT TypeOK',
      'INVARIANT REACH_X',
      '',
    ].join('\n'));
  });
});

describe('withDeadlockOff', () => {
  it('replaces any CHECK_DEADLOCK with CHECK_DEADLOCK FALSE', () => {
    const text = withDeadlockOff(CFG);
    expect(text).not.toContain('CHECK_DEADLOCK TRUE');
    expect(text.endsWith('CHECK_DEADLOCK FALSE\n')).toBe(true);
  });
});
