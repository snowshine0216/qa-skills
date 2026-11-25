import { describe, expect, it } from 'vitest';
import { walksMarkdown } from '../../lib/model/walksMarkdown.mjs';

const s = (step, to, extra = {}) => ({ step, to, arrow: false, newArrow: false, case: null, ...extra });
const record = {
  schema: 'formal-walks/v1', at: '2026-11-25T00:00:00.000Z', module: 'XOnBase', target: 'cases', maxSteps: 12,
  graphStates: 229095, targetArrows: 3, coveredArrows: 2,
  walks: [
    { id: 'W1', fixture: [{ path: 'ext.setting', value: '"report"' }], start: 'Report closed', steps: [
      s('you open the editor URL', 'Editor paused', { arrow: true, newArrow: true, case: 'TC-17' }),
      s('[YouHide]', 'Editor paused'),
      s('you click x', 'Editor paused, changed', { arrow: true, newArrow: true, case: 'TC-02, TC-10' }),
    ] },
    { id: 'W2', fixture: [], start: 'Report closed', steps: [
      s('you open the editor URL', 'Editor paused', { arrow: true, case: 'TC-17' }),
    ] },
  ],
  uncovered: [{ from: 'Asked', step: 'you choose Save', to: 'Report closed' }],
};

describe('walksMarkdown', () => {
  const text = walksMarkdown(record, ['W2']);

  it('opens with a title and a one-line summary', () => {
    expect(text.split('\n').slice(0, 3)).toEqual([
      '# Model walks: XOnBase',
      '',
      '2 walks, 4 steps; they take 2 of 3 target arrows (the arrows coverage.md maps to cases), at most 12 steps a walk, from a graph of 229,095 states. 1 target arrow is not covered.',
    ]);
  });

  it('maps each case to the walks that take it, in case order', () => {
    expect(text).toContain(['| Case | Walks |', '|---|---|', '| TC-02 | W1 |', '| TC-10 | W1 |', '| TC-17 | W1, W2 |'].join('\n'));
  });

  it('writes each walk as numbered steps, with the fixture, the case ids and the bracketed hidden steps', () => {
    expect(text).toContain([
      '## W1', '', 'Start: Report closed. Set up: ext.setting = "report".', '',
      '1. you open the editor URL → Editor paused (TC-17)',
      '2. [YouHide] → Editor paused',
      '3. you click x → Editor paused, changed (TC-02, TC-10)',
    ].join('\n'));
  });

  it('flags a walk whose first leg is longer than the step limit', () => {
    expect(text).toContain(['## W2', '', 'Start: Report closed. Its first leg is longer than 12 steps.'].join('\n'));
  });

  it('lists the target arrows no walk takes', () => {
    expect(text).toContain(['## Not covered', '', '| From | Step | To |', '|---|---|---|', '| Asked | you choose Save | Report closed |'].join('\n'));
  });

  it('marks a target arrow with no case on an --all run', () => {
    const all = { ...record, target: 'all', walks: [{ ...record.walks[0], steps: [s('you go', 'There', { arrow: true })] }], uncovered: [] };
    const out = walksMarkdown(all, []);
    expect(out).toContain('1. you go → There (arrow, no case)');
    expect(out).toContain('(all base × feature arrows)');
    expect(out).not.toContain('## Not covered');
  });
});
