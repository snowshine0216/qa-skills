import { describe, expect, it } from 'vitest'
import { isLinkedRecord, isUnit, runDirsOf } from '../../../lib/collector/settle/recordLinks.mjs'

const record = (skill, ref, context = {}) => ({ id: `task-metric:${ref}`, lane: 'task-metric', facts: { skill, context }, source: { kind: 'taskmetrics', ref } })

describe('runDirsOf: the run folders a record speaks for', () => {
  it('is the folder above its metrics/ file', () => {
    expect(runDirsOf(record('qa-test-run', 'qa-test-run/BCIN-3/runs/r1/metrics/test_run_r1.json'))).toEqual(['qa-test-run/BCIN-3/runs/r1'])
  })

  it('adds a shared_session record\'s shared runs, each once', () => {
    const shared = record('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/A/metrics/shared.json', { shared_runs: 'qa-wdio-fix-jobs/A; qa-wdio-fix-jobs/B' })
    expect(runDirsOf(shared)).toEqual(['qa-wdio-fix-jobs/A', 'qa-wdio-fix-jobs/B'])
  })

  it('adds a defect-verify batch record\'s batch runs (KEY/run under defect-verify/), each once', () => {
    const batch = record('defect-verify', 'defect-verify/BCIN-1/run-a/metrics/verify_batch_s1.json', { batch_runs: 'BCIN-1/run-a; BCIN-2/run-b' })
    expect(runDirsOf(batch)).toEqual(['defect-verify/BCIN-1/run-a', 'defect-verify/BCIN-2/run-b'])
  })

  it('is empty for a ref with no metrics/ folder', () => {
    expect(runDirsOf(record('qa-test-plan', 'qa-test-plan/BCIN-2/test-plan.md'))).toEqual([])
  })
})

describe('which rows take part', () => {
  it('records of the five run skills link; automation-review records do not', () => {
    expect(['qa-wdio-fix-jobs', 'qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'defect-verify'].every((s) => isLinkedRecord(record(s, 'x/metrics/y.json')))).toBe(true)
    expect(isLinkedRecord(record('automation-review', 'automation-review/a/d/metrics/y.json'))).toBe(false)
  })

  it('units: fix-jobs fix rows, plan scenarios, run findings, author PRs and verify rows', () => {
    const r = (lane, kind, ref, facts = {}) => ({ lane, source: { kind, ref }, facts })
    expect(isUnit(r('fix', 'fixjobs-run', 'qa-wdio-fix-jobs/A/events/x.json'))).toBe(true)
    expect(isUnit(r('fix', 'areview-fix', 'qa-wdio-fix-jobs/A/x', { fixJobsRefs: ['qa-wdio-fix-jobs/A/x'] }))).toBe(false)
    expect(isUnit(r('run-finding', 'qa-test-run', 'qa-test-run/K/runs/r1/x.md', { kind: 'run' }))).toBe(false)
    expect(isUnit(r('verify', 'jira-issue', 'jira:K'))).toBe(true)
    expect(isUnit(r('pipeline-tc', 'areview-case', 'output/automation-review/a/d/cases/x.json'))).toBe(false)
    expect(isUnit(r('session-usage', 'usage-claude', 'c'))).toBe(false)
  })
})
