import { expect, test } from 'vitest'
import { guessKind } from '../../lib/pr/kind.mjs'

// T13-01 spec (a) D8: the five kind rules, first match wins; title and branch rules are compared before
// either wins, so a disagreement is a conflict. When both agree, the basis is the branch (spec (c) example:
// #25170 `QAC-569; …` on `fix/…` shows `ai-fix (branch)`).
const KINDS = [
  ['1 a valid block kind wins over title and branch', { blockKind: 'new-automation', title: 'QAC-569; stabilize', headRef: 'fix/a' },
    { kind: 'new-automation', basis: 'results-block' }],
  ['2 title QAC-569; alone', { title: 'QAC-569; stabilize export oracles', headRef: 'QAC-569-export' }, { kind: 'ai-fix', basis: 'title' }],
  ['2 branch fix/ alone', { title: 'Stabilize export oracles', headRef: 'fix/export-20261019' }, { kind: 'ai-fix', basis: 'branch' }],
  ['2 title and branch agree on ai-fix', { title: 'QAC-569; stabilize', headRef: 'fix/report-editor-20261019' }, { kind: 'ai-fix', basis: 'branch' }],
  ['3 title <KEY>: WDIO coverage alone', { title: 'QAC-0001: WDIO coverage for search shortcuts', headRef: 'feature/x' },
    { kind: 'new-automation', basis: 'title' }],
  ['3 branch qa/ alone', { title: 'Add search shortcut checks', headRef: 'qa/QAC-0001-search' }, { kind: 'new-automation', basis: 'branch' }],
  ['3 title and branch agree on new-automation', { title: 'BC12-7: WDIO coverage for grid', headRef: 'qa/BC12-7-grid' },
    { kind: 'new-automation', basis: 'branch' }],
  ['4 ai-fix title on a qa/ branch is a conflict', { title: 'QAC-569; stabilize', headRef: 'qa/QAC-0001' }, { kind: 'unknown', basis: 'conflict' }],
  ['4 coverage title on a fix/ branch is a conflict', { title: 'QAC-0001: WDIO coverage for grid', headRef: 'fix/grid' },
    { kind: 'unknown', basis: 'conflict' }],
  ['5 neither title nor branch matches', { title: 'Update README', headRef: 'docs/readme' }, { kind: 'unknown', basis: 'no-match' }],
  ['5 title rules are exact: no space before, colon not semicolon, lowercase key', { title: ' QAC-569; x', headRef: 'feature/fix/x' },
    { kind: 'unknown', basis: 'no-match' }],
  ['5 QAC-569: (colon) is not the ai-fix title', { title: 'QAC-569: stabilize', headRef: 'main' }, { kind: 'unknown', basis: 'no-match' }],
  ['5 a lowercase key is not the coverage title', { title: 'qac-1: WDIO coverage', headRef: 'main' }, { kind: 'unknown', basis: 'no-match' }],
  ['5 an unknown branch (detail unavailable) and no title match', { title: 'Something', headRef: null }, { kind: 'unknown', basis: 'no-match' }],
  ['2 an unknown branch still lets the title rule match', { title: 'QAC-569; x', headRef: null }, { kind: 'ai-fix', basis: 'title' }],
]

test.each(KINDS)('T13-01 kind rule %s', (_name, facts, expected) => {
  expect(guessKind(facts)).toEqual(expected)
})
