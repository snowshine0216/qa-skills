// skills/qa-artifact-map/scripts/test/status.test.mjs
import { describe, it, expect } from 'vitest'
import { deriveStatus, parseRound } from '../lib/status.mjs'

describe('deriveStatus', () => {
  const table = [
    // rule 1: rejected timestamp suffix
    ['qa_plan_final.md.rejected-20260115_093000Z', ['qa_plan_final.md.rejected-20260115_093000Z'], 'rejected'],
    // rule 2: halt_*.md
    ['halt_missing-source.md', ['halt_missing-source.md'], 'halted'],
    // rule 3: .bak- marker
    ['qa_plan_final.md.bak-20260110', ['qa_plan_final.md.bak-20260110'], 'superseded'],
    // rule 3: _pre-refine_ timestamp marker
    ['qa_plan_final_pre-refine_20260110_120000Z.md', ['qa_plan_final_pre-refine_20260110_120000Z.md'], 'superseded'],
    // rule 3: _pre-decision_ marker
    ['coverage_ledger_pre-decision_draft.json', ['coverage_ledger_pre-decision_draft.json'], 'superseded'],
    // rule 4: round suffix, higher round exists among siblings -> superseded
    ['scenario_r1.md', ['scenario_r1.md', 'scenario_r2.md'], 'superseded'],
    // rule 4 sibling: the highest round itself -> final (no rule-5 match, falls through)
    ['scenario_r2.md', ['scenario_r1.md', 'scenario_r2.md'], 'final'],
    // rule 4: round suffix present but no higher round among siblings -> not superseded by this rule
    ['scenario_r1.md', ['scenario_r1.md'], 'final'],
    // rule 4: legacy attempt directories share scenario + result filename
    ['scenarios/scenario-06/attempts/1/result.json', [
      'scenarios/scenario-06/attempts/1/result.json',
      'scenarios/scenario-06/attempts/2/result.json',
    ], 'superseded'],
    ['scenarios/scenario-06/attempts/2/result.json', [
      'scenarios/scenario-06/attempts/1/result.json',
      'scenarios/scenario-06/attempts/2/result.json',
    ], 'final'],
    // rule 5: -manifest.json suffix
    ['coverage_ledger-manifest.json', ['coverage_ledger-manifest.json'], 'n/a'],
    // rule 5: exact run.json
    ['run.json', ['run.json'], 'n/a'],
    // rule 5: exact task.json
    ['task.json', ['task.json'], 'n/a'],
    // rule 6: fallthrough
    ['qa_plan_final.md', ['qa_plan_final.md'], 'final'],
  ]

  it.each(table)('deriveStatus(%j, %j) -> %s', (relPath, allRelPaths, expected) => {
    expect(deriveStatus(relPath, allRelPaths)).toBe(expected)
  })

  it('priority: a rejected file is rejected even if it also has a round suffix pattern in its name', () => {
    const result = deriveStatus(
      'scenario_r1.md.rejected-20260115_093000Z',
      ['scenario_r1.md.rejected-20260115_093000Z', 'scenario_r2.md'],
    )
    expect(result).toBe('rejected')
  })

  it('round comparison does not cross unrelated base names', () => {
    const result = deriveStatus('scenario_r1.md', ['scenario_r1.md', 'other_r5.md'])
    expect(result).toBe('final')
  })

  // Rule 4 scopes "higher round exists" by directory AND extension, not just the
  // shared prefix — deliberately, so two files that happen to share a text prefix
  // in different directories (different stage folders) or different formats (e.g.
  // a .json and a .md) never supersede one another by coincidence.
  it('round comparison does not cross directories, even with a matching prefix and round pattern', () => {
    const result = deriveStatus(
      'phase3/scenario_r1.md',
      ['phase3/scenario_r1.md', 'phase3_archive/scenario_r2.md'],
    )
    expect(result).toBe('final')
  })

  it('round comparison does not cross extensions, even with a matching prefix, directory, and round pattern', () => {
    const result = deriveStatus(
      'phase3/scenario_r1.md',
      ['phase3/scenario_r1.md', 'phase3/scenario_r2.json'],
    )
    expect(result).toBe('final')
  })
})

// parseRound is exported (not just an internal helper of deriveStatus) so
// render.mjs's Round/Attempt column can reuse the same suffix/attempt parsing
// — one place decides what "round" means for a relPath.
describe('parseRound (exported for reuse by render.mjs)', () => {
  it('returns {dir, prefix, ext, round} for a filename with a round suffix', () => {
    expect(parseRound('phase3/scenario_r2.md')).toEqual({
      dir: 'phase3',
      prefix: 'scenario',
      ext: '.md',
      round: 2,
    })
  })

  it('returns null for a filename with no round suffix', () => {
    expect(parseRound('phase3/scenario.md')).toBeNull()
  })

  it('returns the attempt number for a legacy scenario attempt path', () => {
    expect(parseRound('scenarios/scenario-06/attempts/2/result.json')).toEqual({
      dir: 'scenarios/scenario-06/attempts',
      prefix: 'result',
      ext: '.json',
      round: 2,
    })
  })
})
