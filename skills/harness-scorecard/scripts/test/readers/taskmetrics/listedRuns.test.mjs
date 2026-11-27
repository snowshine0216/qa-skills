// listedRuns: the run folders a record's context names (shared_runs; defect-verify batch_runs). Pure.
import { describe, expect, it } from 'vitest'
import { listedRuns } from '../../../lib/readers/taskmetrics/listedRuns.mjs'

const row = (skill, context) => ({ lane: 'task-metric', facts: { skill, context } })

describe('listedRuns', () => {
  it('a shared_session record lists its shared runs, trimmed', () => {
    expect(listedRuns(row('qa-test-run', { shared_runs: 'qa-test-run/A/runs/r1; qa-test-run/A/runs/r2' }))).toEqual(['qa-test-run/A/runs/r1', 'qa-test-run/A/runs/r2'])
  })
  it('a defect-verify batch record lists its batch runs under defect-verify/', () => {
    expect(listedRuns(row('defect-verify', { batch_runs: 'BCIN-1/run-a;BCIN-2/run-b' }))).toEqual(['defect-verify/BCIN-1/run-a', 'defect-verify/BCIN-2/run-b'])
  })
  it('a batch run already under defect-verify/ is not prefixed twice', () => {
    expect(listedRuns(row('defect-verify', { batch_runs: 'defect-verify/BCIN-1/run-a;BCIN-2/run-b' }))).toEqual(['defect-verify/BCIN-1/run-a', 'defect-verify/BCIN-2/run-b'])
  })
  it('batch_runs of another skill, a missing context or a non-string value list nothing', () => {
    expect(listedRuns(row('qa-test-run', { batch_runs: 'A/r' }))).toEqual([])
    expect(listedRuns(row('defect-verify', null))).toEqual([])
    expect(listedRuns(row('defect-verify', { batch_runs: 3 }))).toEqual([])
  })
})
