import { describe, expect, it } from 'vitest';
import { nextFreeCaseIds, reusedCaseIds, reusedIdProblems } from '../../lib/caseIds/reusedIds.mjs';

const frozen = [
  { id: 'TC-01', title: 'Set Remove from the report in Workstation, save and reopen' },
  { id: 'TC-02', title: 'Switch the application back while an author has a report open' },
  { id: 'TC-03', title: 'Radio group keyboard navigation announces labels' },
];

describe('reusedCaseIds', () => {
  it('does not compare when either title is empty (bare heading, id-only line)', () => {
    expect(reusedCaseIds({ frozenCases: [{ id: 'TC-01', title: '' }], planCases: [{ id: 'TC-01', title: 'Smoke' }] })).toEqual([]);
    expect(reusedCaseIds({ frozenCases: [{ id: 'TC-01', title: 'Smoke' }], planCases: [{ id: 'TC-01', title: '  ' }] })).toEqual([]);
  });

  it('passes a kept case with the same title', () => {
    expect(reusedCaseIds({ frozenCases: frozen, planCases: [frozen[0]] })).toEqual([]);
  });

  it('passes an edited case whose title keeps most of its words', () => {
    const planCases = [{ id: 'TC-02', title: '★ Switch the application back while an author has the report open; reload follows' }];
    expect(reusedCaseIds({ frozenCases: frozen, planCases })).toEqual([]);
  });

  it('passes an edited case whose title was expanded with much more detail', () => {
    const frozenCases = [{ id: 'TC-14', title: 'New unsaved blank report follows report mode on "x"' }];
    const planCases = [{
      id: 'TC-14',
      title: '★ Create a new blank report in a report-mode app, add attributes, metrics and a Page-by, "x" and '
        + '"Clear all" before the first save, Save As, reopen: removals kept; a grid-mode app stays grid-only',
    }];
    expect(reusedCaseIds({ frozenCases, planCases })).toEqual([]);
  });

  it('flags a title that shares fewer than half of the shorter title\'s words', () => {
    const frozenCases = [{ id: 'TC-09', title: 'Metric Names chip removes all metrics from the report' }];
    const planCases = [{ id: 'TC-09', title: 'Report prompt answers persist after reprompt' }];
    expect(reusedCaseIds({ frozenCases, planCases })).toHaveLength(1);
  });

  it('flags an id that now names a different case', () => {
    const planCases = [{ id: 'TC-03', title: 'Other report types stay unaffected by report mode' }];
    expect(reusedCaseIds({ frozenCases: frozen, planCases })).toEqual([{
      id: 'TC-03',
      frozenTitle: 'Radio group keyboard navigation announces labels',
      planTitle: 'Other report types stay unaffected by report mode',
      similarity: 0,
    }]);
  });

  it('passes a deleted id that stays retired', () => {
    expect(reusedCaseIds({ frozenCases: frozen, planCases: [frozen[0], frozen[1]] })).toEqual([]);
  });

  it('passes a new id beyond the frozen draft', () => {
    const planCases = [...frozen, { id: 'TC-04', title: 'Embedded authoring follows the app config' }];
    expect(reusedCaseIds({ frozenCases: frozen, planCases })).toEqual([]);
  });
});

describe('nextFreeCaseIds', () => {
  it('continues after the highest id across draft and plan, keeping the padding width', () => {
    expect(nextFreeCaseIds(['TC-01', 'TC-35', 'TC-07'], 2)).toEqual(['TC-36', 'TC-37']);
    expect(nextFreeCaseIds(['TC-099'], 1)).toEqual(['TC-100']);
    expect(nextFreeCaseIds(['TC-001'], 1)).toEqual(['TC-002']);
  });
});

describe('reusedIdProblems', () => {
  it('names the id, both titles and a distinct next free id per reuse', () => {
    const planCases = [
      { id: 'TC-01', title: 'Hierarchy chips follow the app setting' },
      { id: 'TC-03', title: 'Other report types stay unaffected' },
    ];
    expect(reusedIdProblems({ frozenCases: frozen, frozenIds: ['TC-01', 'TC-02', 'TC-03'], planCases })).toEqual([
      'TC-01 is reused: the frozen draft names it "Set Remove from the report in Workstation, save and reopen" '
        + 'but the plan names it "Hierarchy chips follow the app setting"; '
        + 'keep the frozen case under TC-01 or retire it, and give the new case TC-04',
      'TC-03 is reused: the frozen draft names it "Radio group keyboard navigation announces labels" '
        + 'but the plan names it "Other report types stay unaffected"; '
        + 'keep the frozen case under TC-03 or retire it, and give the new case TC-05',
    ]);
  });

  it('reports nothing when ids are stable', () => {
    expect(reusedIdProblems({ frozenCases: frozen, frozenIds: [], planCases: frozen })).toEqual([]);
  });
});
