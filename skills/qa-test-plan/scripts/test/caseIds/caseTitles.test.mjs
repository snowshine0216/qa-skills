import { describe, expect, it } from 'vitest';
import { draftCases, titleSimilarity, titleWords } from '../../lib/caseIds/caseTitles.mjs';

describe('draftCases', () => {
  it('reads bullet cases and strips the priority, star and surface suffix', () => {
    const text = [
      '## Cases', '', '### Functional', '',
      '- TC-01 [P0] ★ Set "Remove from the report" and save (Library-Report / authoring; automate: no: cross-app setup)',
      '- TC-02 [P1] Switch the application back (Library-Report / authoring; automate: yes)',
    ].join('\n');
    expect(draftCases(text)).toEqual([
      { id: 'TC-01', title: 'Set "Remove from the report" and save' },
      { id: 'TC-02', title: 'Switch the application back' },
    ]);
  });

  it('reads heading cases', () => {
    const text = '## Cases\n\n### Functional\n\n##### TC-07 [P2] Clear all removes every chip (Library-Report / authoring; automate: yes)\nPre: x\n';
    expect(draftCases(text)).toEqual([{ id: 'TC-07', title: 'Clear all removes every chip' }]);
  });

  it('ignores case-like lines outside the Cases section and inside code fences', () => {
    const text = [
      '## Risks', '- TC-01 then TC-02 run in order', '## Cases', '```', '- TC-03 [P0] fenced (a / b; automate: no)', '```',
      '- TC-04 [P1] Real case (a / b; automate: no)',
    ].join('\n');
    expect(draftCases(text)).toEqual([{ id: 'TC-04', title: 'Real case' }]);
  });

  it('keeps the first occurrence of an id', () => {
    const text = '## Cases\n- TC-01 [P0] First (a / b; automate: no)\n- TC-01 [P0] Second (a / b; automate: no)\n';
    expect(draftCases(text)).toEqual([{ id: 'TC-01', title: 'First' }]);
  });
});

describe('titleWords', () => {
  it('lowercases, drops marks, punctuation and stop words', () => {
    expect(titleWords('★ Set "Remove from the report" in Workstation')).toEqual(
      new Set(['set', 'remove', 'from', 'report', 'workstation']));
  });
});

describe('titleSimilarity', () => {
  it('is 1 for the same words in another order and 0 for disjoint titles', () => {
    expect(titleSimilarity('Clear all removes chips', 'chips: removes, clear all')).toBe(1);
    expect(titleSimilarity('Clear all removes chips', 'Keyboard focus order')).toBe(0);
  });

  it('is the shared words over the smaller word set, so an expanded title stays similar', () => {
    expect(titleSimilarity('alpha beta gamma', 'alpha beta delta')).toBeCloseTo(2 / 3);
    expect(titleSimilarity('alpha beta', 'alpha beta gamma delta epsilon zeta')).toBe(1);
  });
});
