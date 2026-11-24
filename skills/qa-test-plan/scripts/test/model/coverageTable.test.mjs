import { describe, expect, it } from 'vitest';
import { arrowTable, coverageProblems, parseCoverage } from '../../lib/model/coverageTable.mjs';

const table = [
  '# Coverage',
  'Intro text.',
  '',
  '| From | Step | To | Covered by |',
  '|---|---|---|---|',
  '| Editor live | you open the dialog | Editor live, dialog open | TC-01, TC-03 |',
  '| Editor paused | you open the dialog | Editor paused, dialog open | Not tested: same handler as live (Q2) |',
  '| A \\| B | you x | C | |',
  '| D | you y | E | maybe later |',
  '| F | you z | G | Not tested: |',
].join('\n');

describe('parseCoverage', () => {
  it('reads rows, case ids and dispositions with line numbers', () => {
    const { rows } = parseCoverage(table);
    expect(rows.slice(0, 2)).toEqual([
      { line: 6, from: 'Editor live', step: 'you open the dialog', to: 'Editor live, dialog open', cases: ['TC-01', 'TC-03'], disposition: null },
      { line: 7, from: 'Editor paused', step: 'you open the dialog', to: 'Editor paused, dialog open', cases: [], disposition: 'same handler as live (Q2)' },
    ]);
    expect(rows[2].from).toBe('A | B');
  });

  it('reports rows with no cover, an unreadable cover, or a disposition with no reason', () => {
    expect(parseCoverage(table).problems).toEqual([
      'coverage.md line 8: no case or disposition',
      'coverage.md line 9: "maybe later" is neither TC-n nor "Not tested: <reason>"',
      'coverage.md line 10: "Not tested:" needs a reason',
    ]);
  });

  it('reports a file with no coverage table and a repeated arrow', () => {
    expect(parseCoverage('# Coverage\nnothing').problems).toEqual(['coverage.md has no | From | Step | To | Covered by | table']);
    const twice = ['| From | Step | To | Covered by |', '|---|---|---|---|', '| a | s | b | TC-01 |', '| a | s | b | TC-02 |'].join('\n');
    expect(parseCoverage(twice).problems).toEqual(['coverage.md line 4 repeats the arrow on line 3']);
  });
});

describe('coverageProblems', () => {
  const arrows = [
    { from: 'Editor live', step: 'you open the dialog', to: 'Editor live, dialog open' },
    { from: 'Editor live, dialog open', step: 'you pause', to: 'Editor paused, dialog open' },
  ];
  const rows = parseCoverage(table).rows.slice(0, 2);

  it('reports model arrows the table misses and table rows the model no longer has', () => {
    expect(coverageProblems({ arrows, rows })).toEqual([
      'arrow not covered: "Editor live, dialog open" --[you pause]--> "Editor paused, dialog open"',
      'coverage.md line 7 lists an arrow the model does not have: "Editor paused" --[you open the dialog]--> "Editor paused, dialog open"',
    ]);
  });

  it('reports case ids the plan does not have, when the plan is known', () => {
    expect(coverageProblems({ arrows: arrows.slice(0, 1), rows: rows.slice(0, 1), caseIds: ['TC-01'] }))
      .toEqual(['coverage.md line 6 names TC-03, which is not a plan case']);
    expect(coverageProblems({ arrows: arrows.slice(0, 1), rows: rows.slice(0, 1) })).toEqual([]);
  });
});

describe('parseCoverage on view labels with markdown characters', () => {
  it('keeps From, Step and To exactly as --list wrote them', () => {
    const text = arrowTable([{ from: 'x__y__z', step: 'you *pick*', to: '\`code\`' }]);
    expect(parseCoverage(text).rows[0]).toMatchObject({ from: 'x__y__z', step: 'you *pick*', to: '\`code\`' });
  });
});

describe('arrowTable', () => {
  it('writes a coverage table skeleton the parser reads back', () => {
    const text = arrowTable([{ from: 'A | B', step: 'you x', to: 'C' }]);
    expect(text).toBe(['| From | Step | To | Covered by |', '|---|---|---|---|', '| A \\| B | you x | C |  |', ''].join('\n'));
    expect(parseCoverage(text).rows[0]).toMatchObject({ from: 'A | B', step: 'you x', to: 'C' });
  });
});
