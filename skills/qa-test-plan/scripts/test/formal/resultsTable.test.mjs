// The Results table of model/coverage.md and its checks against the feature folder's runs.jsonl.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NO_RESULTS_TABLE, parseResults, resultsProblems } from '../../lib/formal/resultsTable.mjs';
import { parseRunsIndex } from '../../lib/formal/runsIndex.mjs';

const fixtureDir = new URL('../contract/fixtures/with-model/', import.meta.url);
const coverage = readFileSync(new URL('model/coverage.md', fixtureDir), 'utf8');
const { runs } = parseRunsIndex(readFileSync(new URL('formal/runs.jsonl', fixtureDir), 'utf8'));
const baseRules = new Set(['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME']);
const table = rows => ['# x', '', '| From | Step | To | Covered by |', '|---|---|---|---|', '| a | b | c | TC-01 |', '',
  '## Results', '', '| Result | Kind | Went to |', '|---|---|---|', ...rows, ''].join('\n');

describe('parseResults', () => {
  it('reads the with-model fixture table', () => {
    const { rows, problems } = parseResults(coverage);
    expect(problems).toEqual([]);
    expect(rows.map(r => [r.result, r.kind])).toEqual([
      ['INV_NOLOSS', 'base-rule'], ['INV_ASK', 'base-rule'],
      ['REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE', 'reach'], ['REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT', 'reach'],
    ]);
    expect(rows[2].wentTo).toEqual(['TC-02']);
  });

  it('accepts every documented Went to form, backticks around a rule name, and a list', () => {
    const { rows, problems } = parseResults(table([
      '| `INV_F1` | rule-break | Q1, Align 2 |', '| deadlock | deadlock | none: a model error, fixed |',
      '| Saved filter gap | base-gap | BG-12 |', '| REACH_X | reach | TC-03 |',
    ]));
    expect(problems).toEqual([]);
    expect(rows.map(r => r.wentTo)).toEqual([['Q1', 'Align 2'], [], ['BG-12'], ['TC-03']]);
    expect(rows[0].result).toBe('INV_F1');
    expect(rows[1].none).toBe('a model error, fixed');
  });

  it('reports a bad kind, a bad Went to, a reasonless none and a repeated result', () => {
    const { problems } = parseResults(table([
      '| INV_F1 | bug | Q1 |', '| INV_F2 | rule-break | somewhere |', '| INV_F3 | rule-break | none: |',
      '| INV_F4 | rule-break | Q2 |', '| INV_F4 | rule-break | Q3 |',
    ]));
    expect(problems).toEqual([
      'coverage.md Results line 11: kind "bug" is not rule-break, reach, deadlock, base-rule or base-gap',
      'coverage.md Results line 12: "somewhere" is not Qn, Align n, TC-n, BG-n or "none: <reason>"',
      'coverage.md Results line 13: "none:" needs a reason',
      'coverage.md Results line 15 repeats INV_F4 from line 14',
    ]);
  });

  it('reports a missing table', () => {
    expect(parseResults('| From | Step | To | Covered by |\n|---|---|---|---|\n')).toEqual({ rows: [], problems: [NO_RESULTS_TABLE] });
  });
});

describe('resultsProblems', () => {
  const rows = parseResults(coverage).rows;

  it('passes the with-model fixture: every broken rule of the latest check has a row; able-to-fail broke a feature rule', () => {
    expect(resultsProblems({ rows, runs, baseRules, caseIds: ['TC-01', 'TC-02'] })).toEqual([]);
  });

  it('fails when a rule broken in the latest check run has no row', () => {
    const fewer = rows.filter(r => r.result !== 'INV_ASK');
    expect(resultsProblems({ rows: fewer, runs, baseRules })).toEqual([
      'coverage.md Results has no row for INV_ASK, which broke in the latest check run (2026-11-24T08:08:11.030Z)',
    ]);
  });

  it('fails when a row gives the wrong kind for a result of the latest check run', () => {
    const wrong = rows.map(r => (r.result === 'INV_ASK' ? { ...r, kind: 'rule-break' } : r));
    expect(resultsProblems({ rows: wrong, runs, baseRules })).toEqual([
      'coverage.md Results line 69 says INV_ASK is rule-break; it is a base-rule (latest check run)',
    ]);
  });

  it('fails when no able-to-fail run broke a feature rule (a base rule breaking does not count)', () => {
    const onlyBase = runs.map(r => (r.purpose === 'able-to-fail' ? { ...r, rulesBroken: r.rulesBroken.filter(b => baseRules.has(b.name)) } : r));
    expect(resultsProblems({ rows, runs: onlyBase, baseRules })).toEqual([
      'no able-to-fail run broke a feature rule: break a copy of the module and run run-feature.sh --purpose able-to-fail --feature-dir <feature-dir> on it (behavior-model.md step 5)',
    ]);
  });

  it('fails when there is no check run, and needs a deadlock row when the check deadlocked', () => {
    expect(resultsProblems({ rows, runs: runs.filter(r => r.purpose !== 'check'), baseRules })).toEqual([
      'formal/runs.jsonl has no check run: run run-feature.sh on model/ (behavior-model.md step 4)',
    ]);
    const deadlocked = runs.map(r => (r.purpose === 'check' ? { ...r, deadlock: true } : r));
    expect(resultsProblems({ rows, runs: deadlocked, baseRules })).toEqual([
      'coverage.md Results has no deadlock row, and the latest check run deadlocked (2026-11-24T08:08:11.030Z)',
    ]);
  });

  it('uses the latest check run only', () => {
    const later = { ...runs[0], endedAt: '2026-11-25T00:00:00.000Z', rulesBroken: [{ name: 'INV_F9', steps: 2 }], reach: [] };
    expect(resultsProblems({ rows, runs: [...runs, later], baseRules })).toEqual([
      'coverage.md Results has no row for INV_F9, which broke in the latest check run (2026-11-25T00:00:00.000Z)',
    ]);
  });

  it('names a TC-n in Went to that is not a plan case', () => {
    expect(resultsProblems({ rows, runs, baseRules, caseIds: ['TC-01'] })).toEqual([
      'coverage.md Results line 70 names TC-02, which is not a plan case',
      'coverage.md Results line 71 names TC-02, which is not a plan case',
    ]);
  });
});
