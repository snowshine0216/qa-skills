import { describe, expect, it } from 'vitest';
import { acIdsIn, acMapProblems, cfgInvariants, definedOperators, NO_AC_TABLE, parseAcMap } from '../../lib/model/acMap.mjs';

const table = rows => ['Source: S §14, AC1..AC3', '', '| AC | Text (short) | Maps to | Note |', '|---|---|---|---|', ...rows, ''].join('\n');
const OK_ROWS = [
  '| AC1 | x removes from the report | YouClickXOnAChip, TC-01 | |',
  '| AC2 | last metric | REACH_RFR_LAST_METRIC | |',
  '| AC3 | Clear all | `YouClickClearAll` | |',
];
const defined = new Set(['YouClickXOnAChip', 'YouClickClearAll', 'REACH_RFR_LAST_METRIC', 'INV_GRID_IN_REPORT', 'INV_UNCHECKED']);
const invariants = new Set(['REACH_RFR_LAST_METRIC', 'INV_GRID_IN_REPORT']);
const problemsOf = (rows, extra = {}) => acMapProblems({ map: parseAcMap(table(rows)), defined, invariants, mentioned: [], ...extra });

describe('acIdsIn', () => {
  it('finds AC ids with sub-letters, once each, in order of first sight', () => {
    expect(acIdsIn('AC4b and AC2, then AC4b again; AC10.')).toEqual(['AC4b', 'AC2', 'AC10']);
  });

  it('reads a spaced dash before a bare number as prose, not a range', () => {
    expect(acIdsIn('AC4 - 10 rows are shown')).toEqual(['AC4']);
    expect(acIdsIn('AC4 – AC6 and AC8 .. AC9')).toEqual(['AC4', 'AC5', 'AC6', 'AC8', 'AC9']);
  });

  it('expands numeric ranges written with a dash, an en dash or ..', () => {
    expect(acIdsIn('AC1–3 and AC8-9, AC5..AC6')).toEqual(['AC1', 'AC2', 'AC3', 'AC8', 'AC9', 'AC5', 'AC6']);
  });

  it('ignores words that only start with AC and identifiers that run on', () => {
    expect(acIdsIn('ACL ACTION MAC1 AC1Holds AC4bx AC5-related')).toEqual(['AC5']);
  });
});

describe('parseAcMap', () => {
  it('reads the declared range, the rows and their mappings', () => {
    const map = parseAcMap(table([...OK_ROWS, '| AC4c | Template session | not modelled: static gate, no interleaving | TC-16 |']));
    expect(map.problems).toEqual([]);
    expect(map.ranges).toEqual([{ from: 1, to: 3, line: 1 }]);
    expect(map.rows.map(({ id, names, notModelled }) => ({ id, names, notModelled }))).toEqual([
      { id: 'AC1', names: ['YouClickXOnAChip', 'TC-01'], notModelled: null },
      { id: 'AC2', names: ['REACH_RFR_LAST_METRIC'], notModelled: null },
      { id: 'AC3', names: ['YouClickClearAll'], notModelled: null },
      { id: 'AC4c', names: [], notModelled: 'static gate, no interleaving' },
    ]);
    expect(map.rows[0].line).toBe(5);
  });

  it('reports a file with no table', () => {
    expect(parseAcMap('# nothing here\n').problems).toEqual([NO_AC_TABLE]);
  });

  it('reports an empty not-modelled reason, an empty cell, a bad id and a bad name', () => {
    const map = parseAcMap(table(['| AC1 | a | not modelled:  | |', '| AC2 | b |  | |', '| A3 | c | YouClickClearAll | |',
      '| AC3 | d | You click x | |']));
    expect(map.problems).toEqual([
      'ac-map.md line 5 (AC1): "not modelled:" needs a reason',
      'ac-map.md line 6 (AC2): Maps to is empty; name a rule, reach target or action, or write "not modelled: <reason>"',
      'ac-map.md line 7: "A3" is not an AC id (AC<n> or AC<n><letter>)',
      'ac-map.md line 8 (AC3): "You click x" is not a TLA+ operator name or a TC id',
    ]);
  });

  it('accepts the American spelling "not modeled"', () => {
    expect(parseAcMap(table(['| AC1 | a | Not modeled: privileges | |'])).rows[0].notModelled).toBe('privileges');
  });
});

describe('acMapProblems', () => {
  it('passes a complete map', () => {
    expect(problemsOf(OK_ROWS)).toEqual([]);
  });

  it('reports an AC a source mentions that has no row', () => {
    const mentioned = [{ file: 'briefing.md', ids: ['AC2', 'AC4b'] }, { file: 'XButton.tla', ids: ['AC4b', 'AC7'] }];
    expect(problemsOf(OK_ROWS, { mentioned })).toEqual([
      'AC4b appears in briefing.md, XButton.tla but has no row in model/ac-map.md',
      'AC7 appears in XButton.tla but has no row in model/ac-map.md',
    ]);
  });

  it('reports a gap in the declared range', () => {
    expect(problemsOf([OK_ROWS[0], OK_ROWS[2]])).toEqual(['AC2 is in the declared range AC1..AC3 (line 1) but has no row']);
  });

  it('reports an undefined name and a rule that is defined but not checked', () => {
    expect(problemsOf([...OK_ROWS, '| AC3b | e | INV_UNCHECKED, YouDoNothing | |'])).toEqual([
      'ac-map.md line 8 (AC3b): INV_UNCHECKED is defined but not checked: add INVARIANT INV_UNCHECKED to the feature cfg',
      'ac-map.md line 8 (AC3b): YouDoNothing is not defined in the module or its base',
    ]);
  });

  it('reports a row that maps only to plan cases, and a case the plan does not have', () => {
    expect(problemsOf([...OK_ROWS, '| AC3b | e | TC-01, TC-99 | |'], { caseIds: ['TC-01'] })).toEqual([
      'ac-map.md line 8 (AC3b): TC-99 is not a plan case',
      'ac-map.md line 8 (AC3b): maps only to plan cases; a TC id is a secondary reference, add a rule, reach target or action, or "not modelled: <reason>"',
    ]);
  });

  it('reports a duplicate row', () => {
    expect(problemsOf([...OK_ROWS, '| AC2 | again | YouClickClearAll | |'])).toEqual(['ac-map.md line 8 repeats AC2 from line 6']);
  });

  it('carries the parse problems', () => {
    expect(problemsOf([...OK_ROWS, '| AC4 | x | not modelled: | |'])).toEqual(['ac-map.md line 8 (AC4): "not modelled:" needs a reason']);
  });
});

describe('definedOperators', () => {
  it('lists operators defined at the start of a line, with or without parameters', () => {
    const tla = 'EXTENDS Base\nUnits == {"A"}\nG(v) == 1\n  Inner == 2\nRECURSIVE Val(_)\nINV_X == TRUE\n\\* Fake == 3\n';
    expect([...definedOperators(tla)]).toEqual(['Units', 'G', 'INV_X']);
  });
});

describe('cfgInvariants', () => {
  it('lists INVARIANT and INVARIANTS names', () => {
    expect([...cfgInvariants('SPECIFICATION Spec\nINVARIANT TypeOK\nINVARIANTS INV_A INV_B\n\\* INVARIANT INV_C\nCONSTANT X = 1\n')])
      .toEqual(['TypeOK', 'INV_A', 'INV_B']);
  });

  it('reads a multi-line INVARIANTS block and skips a block comment', () => {
    expect([...cfgInvariants('INVARIANTS\n  INV_A\n  REACH_B\n(*\nINVARIANT INV_OLD\n*)\nCONSTANT X = 1\n')])
      .toEqual(['INV_A', 'REACH_B']);
  });
});
