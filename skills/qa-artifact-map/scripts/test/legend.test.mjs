// skills/qa-artifact-map/scripts/test/legend.test.mjs
import { describe, it, expect } from 'vitest'
import { buildLegendRows } from '../lib/legend.mjs'

const target = {
  stages: [
    { stageId: 'phase2', name: 'Source-family analysis', description: 'Analyzes sources', agents: 'qa-source-analyzer' },
    { stageId: 'phase3', name: 'Scenario drafting', description: 'Drafts scenarios', agents: 'qa-scenario-drafter' },
    { stageId: 'phase5', name: 'Review', description: 'Reviews the draft', agents: 'qa-reviewer' },
  ],
}

const classifiedRows = [
  { relPath: 'phase2/source_family.json', stageId: 'phase2', status: 'final' },
  { relPath: 'phase3/qa_plan_r1.md', stageId: 'phase3', status: 'superseded' },
  { relPath: 'phase3/qa_plan_r2.md', stageId: 'phase3', status: 'final' },
  { relPath: 'phase3/halt_missing.md', stageId: 'phase3', status: 'halted' },
  { relPath: 'phase5/review.md.rejected-20260115_093000Z', stageId: 'phase5', status: 'rejected' },
]

describe('buildLegendRows', () => {
  it('emits one row per target.stages entry, in stage order', () => {
    const rows = buildLegendRows(target, classifiedRows)
    expect(rows.map((r) => r.stageId)).toEqual(['phase2', 'phase3', 'phase5'])
  })

  it('carries stage metadata through unchanged', () => {
    const rows = buildLegendRows(target, classifiedRows)
    expect(rows[0]).toMatchObject({
      stageId: 'phase2',
      name: 'Source-family analysis',
      description: 'Analyzes sources',
      agents: 'qa-source-analyzer',
    })
  })

  it('computes artifactCount as the number of classified rows for that stage', () => {
    const rows = buildLegendRows(target, classifiedRows)
    const phase3 = rows.find((r) => r.stageId === 'phase3')
    expect(phase3.artifactCount).toBe(3)
  })

  it('computes rejectedOrHaltedCount by filtering status among rejected/halted only', () => {
    const rows = buildLegendRows(target, classifiedRows)
    const phase3 = rows.find((r) => r.stageId === 'phase3')
    const phase5 = rows.find((r) => r.stageId === 'phase5')
    expect(phase3.rejectedOrHaltedCount).toBe(1) // halt_missing.md only; superseded/final don't count
    expect(phase5.rejectedOrHaltedCount).toBe(1) // rejected
  })

  it('returns zero counts for a stage with no matching artifacts', () => {
    const rows = buildLegendRows({ stages: [{ stageId: 'phase9', name: 'Unused', description: 'n/a', agents: '' }] }, classifiedRows)
    expect(rows[0].artifactCount).toBe(0)
    expect(rows[0].rejectedOrHaltedCount).toBe(0)
  })

  it('returns an empty array when the target has no stages', () => {
    expect(buildLegendRows({ stages: [] }, classifiedRows)).toEqual([])
  })
})
