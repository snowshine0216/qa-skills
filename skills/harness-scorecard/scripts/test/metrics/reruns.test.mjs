// A same-day re-run (`-N` run folder) is a retry of its base run for the per-case metrics (issue #1307). Pure.
import { describe, expect, it } from 'vitest'
import { rerunOf, triageCases } from '../../lib/metrics/reruns.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

describe('rerunOf', () => {
  it('names the base run of a -N run id, and null for a base run or no run id', () => {
    expect(rerunOf('grid:2026-11-26-2')).toBe('grid:2026-11-26')
    expect(rerunOf('reporteditor:2026-11-21-12')).toBe('reporteditor:2026-11-21')
    expect(rerunOf('grid:2026-11-26')).toBeNull()
    expect(rerunOf(null)).toBeNull()
  })
})

describe('triageCases', () => {
  const base = tm('a', { tcId: 'TC9_01', runId: 'grid:2026-11-26', attempts: [attempt(1, 'judge', 1), attempt(2, 'judge-repair', 2)] })
  const rerun = tm('b', { tcId: 'TC9_01', runId: 'grid:2026-11-26-2', attempts: [attempt(1, 'judge', 4)] })
  const other = tm('c', { tcId: 'TC8_01', runId: 'grid:2026-11-26-2', attempts: [attempt(1, 'judge', 8)] })

  it('joins a TC of a re-run to the same TC of its base run, numbering the re-run attempts after the base ones', () => {
    const cases = triageCases([rerun, other, base])
    expect(cases).toHaveLength(2)
    const joined = cases.find((c) => c.records.length === 2)
    expect(joined.records.map((r) => r.id)).toEqual([base.id, rerun.id])
    expect(joined.attempts.map((a) => [a.n, a.kind])).toEqual([[1, 'judge'], [2, 'judge-repair'], [3, 'judge']])
  })

  it('a re-run TC its base run never triaged is a case of its own, starting at attempt 1', () => {
    const alone = triageCases([other]).at(0)
    expect(alone.attempts.map((a) => a.n)).toEqual([1])
  })

  it('the same TC in two jobs is two cases, in a run and in its re-run', () => {
    const jobs = ['Dark', 'Red'].flatMap((job) => ['grid:2026-11-26', 'grid:2026-11-26-2'].map((runId) => tm(`${job}${runId}`, { job, tcId: 'TC9_01', runId })))
    expect(triageCases(jobs).map((c) => c.records.length)).toEqual([2, 2])
  })

  it('a record with no TC is its own case', () => {
    const noTc = [tm('x', { runId: 'grid:2026-11-26' }), tm('y', { runId: 'grid:2026-11-26-2' })]
    expect(triageCases(noTc)).toHaveLength(2)
  })
})
