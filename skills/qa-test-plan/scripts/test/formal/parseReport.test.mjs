// parseReport on real statechart report.md files (base, B3, c1, c1's holding variant), plus odd and missing input.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReport } from '../../lib/formal/parseReport.mjs';

const fixture = name => readFileSync(new URL(`fixtures/tlc/${name}/report.md`, import.meta.url), 'utf8');

describe('parseReport', () => {
  it('reads the breaks and the rules that hold on the base run', () => {
    expect(parseReport(fixture('base'))).toEqual({
      breaks: [{ name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_ASK', steps: 3 }],
      held: ['TypeOK', 'INV_LIVE', 'INV_CONSUME', 'NoDeadlock'],
      notChecked: [],
    });
  });

  it('reads the reach targets of B3 as breaks with their steps', () => {
    expect(parseReport(fixture('b3')).breaks).toEqual([
      { name: 'INV_NOLOSS', steps: 3 },
      { name: 'INV_ASK', steps: 3 },
      { name: 'REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE', steps: 5 },
      { name: 'REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT', steps: 5 },
    ]);
  });

  it('reads the rules not checked on c1', () => {
    const report = parseReport(fixture('c1'));
    expect(report.held).toEqual([]);
    expect(report.notChecked).toEqual(['TypeOK', 'INV_LIVE', 'INV_CONSUME', 'TypeOK_F', 'INV_F1', 'INV_F3', 'INV_F5',
      'INV_F6', 'INV_F7', 'INV_F8', 'INV_F10', 'NoDeadlock']);
    expect(report.breaks.map(b => b.name)).toEqual(['INV_NOLOSS', 'INV_ASK', 'INV_F9', 'INV_F2', 'INV_F4']);
  });

  it('reads a run where every rule holds', () => {
    expect(parseReport(fixture('c1-holds'))).toEqual({
      breaks: [],
      held: ['TypeOK', 'INV_LIVE', 'INV_CONSUME', 'TypeOK_F', 'INV_F1', 'INV_F3', 'INV_F5', 'INV_F6', 'INV_F7', 'INV_F10',
        'INV_F8', 'NoDeadlock'],
      notChecked: [],
    });
  });

  it('reads the steps of a property counterexample and leaves them null when the report gives none', () => {
    const text = [
      '# M', '', '## LIVE_P breaks', "TLC's counterexample is in tlc-LIVE_P.out. It has 1 step:", '0. a',
      '', '## INV_X breaks', 'TLC found a counterexample. It is in tlc-INV_X.out.',
    ].join('\n');
    expect(parseReport(text).breaks).toEqual([{ name: 'LIVE_P', steps: 1 }, { name: 'INV_X', steps: null }]);
  });

  it('reads a rule list that wraps over several lines, and stops at the first line that is not names', () => {
    const text = [
      '# M', '', '## Rules that hold', 'TypeOK, INV_LIVE,', 'INV_CONSUME,', '  INV_F1, NoDeadlock', '',
      '## Rules not checked', 'INV_F2, INV_F3,', 'INV_F4', 'After the first break, each TLC run stops at 100,000 distinct states.',
    ].join('\n');
    expect(parseReport(text)).toEqual({
      breaks: [], held: ['TypeOK', 'INV_LIVE', 'INV_CONSUME', 'INV_F1', 'NoDeadlock'], notChecked: ['INV_F2', 'INV_F3', 'INV_F4'],
    });
  });

  it('gives null when report.md is missing', () => {
    expect(parseReport(null)).toEqual({ breaks: null, held: null, notChecked: null });
  });
});
