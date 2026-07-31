// skills/qa-artifact-map/scripts/test/runSummaryCompute.test.mjs
import { describe, it, expect } from 'vitest'
import { computeRunSummary } from '../lib/runSummaryCompute.mjs'

const target = { stages: [{ stageId: 'phase3', name: 'Drafting', description: '', agents: '' }] }

const classifiedRows = [
  { relPath: 'phase3/qa_plan_r1.md', stageId: 'phase3', status: 'superseded' },
  { relPath: 'phase3/qa_plan_r2.md', stageId: 'phase3', status: 'final' },
  { relPath: 'phase3/halt_missing.md', stageId: 'phase3', status: 'halted' },
  { relPath: 'review.md.rejected-20260115_093000Z', stageId: 'phase5', status: 'rejected' },
  { relPath: 'run.json', stageId: 'phase0', status: 'n/a' },
  { relPath: 'random/mystery.bin', stageId: 'unclassified', status: 'final' },
]

describe('computeRunSummary', () => {
  it('aggregates counts.byStatus from the classified rows', () => {
    const summary = computeRunSummary(classifiedRows, target)
    expect(summary.counts.byStatus).toEqual({
      superseded: 1,
      final: 2,
      halted: 1,
      rejected: 1,
      'n/a': 1,
    })
  })

  it('lists relPaths of rows whose stageId is unclassified', () => {
    const summary = computeRunSummary(classifiedRows, target)
    expect(summary.unclassifiedFiles).toEqual(['random/mystery.bin'])
  })

  it('sets narrative to null (a later task fills this in via an LLM step)', () => {
    const summary = computeRunSummary(classifiedRows, target)
    expect(summary.narrative).toBeNull()
  })

  it('returns zeroed/empty aggregates for an empty row set', () => {
    const summary = computeRunSummary([], target)
    expect(summary).toEqual({ counts: { byStatus: {} }, unclassifiedFiles: [], narrative: null })
  })

  it('is pure: repeated calls on the same input produce identical output', () => {
    const a = computeRunSummary(classifiedRows, target)
    const b = computeRunSummary(classifiedRows, target)
    expect(a).toEqual(b)
  })
})
