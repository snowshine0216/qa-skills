import { describe, expect, it } from 'vitest';
import { MODEL_TABLE_HEADING, modelTableProblems } from '../../lib/briefing/modelTable.mjs';

const table = rows => ['| From | Step | To | Covered by |', '|---|---|---|---|', ...rows].join('\n');
const ROWS = [
  '| Editor live, matches saved | you open the DE editor | DE editor open over matches saved | TC-01 |',
  '| Editor live, unsaved change executed | you open the DE editor | DE editor open over unsaved change executed | TC-01, TC-02 |',
  '| Asked: save your report?, unsaved DE | you choose Save | Report closed | Not tested: covered by the base save probes |',
];
const coverageText = `# Coverage\n\nIntro.\n\n${table(ROWS)}\n\nAble to fail: dropped the guard; INV_DE broke.\n`;
const planText = [
  '## Coverage', '| Source | Requirement / risk | Cases |', '|---|---|---|',
  '| Behavior model ([model/coverage.md](model/coverage.md)) | Every base × feature arrow maps to a case or Not tested | TC-01, TC-02 |',
  '', '## Cases',
].join('\n');
const briefing = rows => ['# Briefing', '## ⚠ Risks to watch', '- **Loss.** TC-01.', '',
  MODEL_TABLE_HEADING, '', 'Copied from model/coverage.md.', '', '<details><summary>3 arrows</summary>', '',
  table(rows), '', '</details>', '', '## Objects to provide', '- Pending environment.'].join('\n');

describe('modelTableProblems', () => {
  it('accepts a briefing whose arrow table matches model/coverage.md and a plan that links it', () => {
    expect(modelTableProblems({ planText, briefingText: briefing(ROWS), coverageText })).toEqual([]);
  });

  it('ignores row order and markdown in Covered by', () => {
    const rows = [ROWS[2], ROWS[1].replace('TC-01, TC-02', '**TC-01, TC-02**'), ROWS[0]];
    expect(modelTableProblems({ planText, briefingText: briefing(rows), coverageText })).toEqual([]);
  });

  it('has nothing to check when there is no model and no table', () => {
    const text = '# Briefing\n## Objects to provide\n- None.';
    expect(modelTableProblems({ planText: '## Coverage\n', briefingText: text, coverageText: null })).toEqual([]);
  });

  it('requires the briefing section when model/coverage.md exists', () => {
    const text = '# Briefing\n## Objects to provide\n- None.';
    expect(modelTableProblems({ planText, briefingText: text, coverageText }))
      .toEqual([`model/coverage.md exists but briefing.md has no "${MODEL_TABLE_HEADING}" section`]);
  });

  it('requires an arrow table inside the briefing section', () => {
    const text = `# Briefing\n${MODEL_TABLE_HEADING}\nSee the model.\n## Objects to provide\n- None.`;
    expect(modelTableProblems({ planText, briefingText: text, coverageText }))
      .toEqual([`briefing.md "${MODEL_TABLE_HEADING}" has no | From | Step | To | Covered by | table`]);
  });

  it('reports a briefing table with no model/coverage.md behind it', () => {
    expect(modelTableProblems({ planText, briefingText: briefing(ROWS), coverageText: null })).toEqual([
      `briefing.md has "${MODEL_TABLE_HEADING}" but model/coverage.md is missing`,
      'test-plan.md Coverage links model/coverage.md, which is missing: delete the row or add the model',
    ]);
  });

  it('reports missing, extra and differently covered arrows', () => {
    const rows = [
      ROWS[0].replace('| TC-01 |', '| TC-02 |'),
      ROWS[1],
      '| Report closed | you reopen | Editor live, matches saved | TC-01 |',
    ];
    expect(modelTableProblems({ planText, briefingText: briefing(rows), coverageText })).toEqual([
      'briefing.md arrow table misses "Asked: save your report?, unsaved DE" --[you choose Save]--> "Report closed" from model/coverage.md',
      'briefing.md arrow table lists "Report closed" --[you reopen]--> "Editor live, matches saved", which model/coverage.md does not have',
      'briefing.md arrow table says "TC-02" for "Editor live, matches saved" --[you open the DE editor]--> "DE editor open over matches saved"; model/coverage.md says "TC-01"',
    ]);
  });

  it('requires a plan Coverage row that links model/coverage.md', () => {
    const unlinked = planText.replace('([model/coverage.md](model/coverage.md))', '');
    expect(modelTableProblems({ planText: unlinked, briefingText: briefing(ROWS), coverageText }))
      .toEqual(['test-plan.md Coverage has no row linking model/coverage.md']);
  });

  it('does not count a link outside the Coverage section', () => {
    const elsewhere = planText.replace('([model/coverage.md](model/coverage.md))', '')
      + '\n- See [model/coverage.md](model/coverage.md).';
    expect(modelTableProblems({ planText: elsewhere, briefingText: briefing(ROWS), coverageText }))
      .toEqual(['test-plan.md Coverage has no row linking model/coverage.md']);
  });

  it('reports a plan Coverage row that links model/coverage.md when the file is missing', () => {
    const text = '# Briefing\n## Objects to provide\n- None.';
    expect(modelTableProblems({ planText, briefingText: text, coverageText: null }))
      .toEqual(['test-plan.md Coverage links model/coverage.md, which is missing: delete the row or add the model']);
  });

  it('reports an arrow the briefing table lists twice', () => {
    const rows = [...ROWS, ROWS[0].replace('| TC-01 |', '| TC-02 |')];
    expect(modelTableProblems({ planText, briefingText: briefing(rows), coverageText })).toEqual([
      'briefing.md arrow table lists "Editor live, matches saved" --[you open the DE editor]--> "DE editor open over matches saved" more than once',
    ]);
  });

  it('reports a model/coverage.md with no arrow table', () => {
    expect(modelTableProblems({ planText, briefingText: briefing(ROWS), coverageText: '# Coverage\nTBD\n' }))
      .toEqual(['model/coverage.md has no | From | Step | To | Covered by | table']);
  });
});
