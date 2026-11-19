import { describe, it, expect } from 'vitest'
import { childSnapshot, countJobs, renderCounts, summaryJobs } from '../../lib/render/counts.mjs'
import { syntheticCases, syntheticRun, syntheticSnapshots } from './fixtures/synthetic.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'

describe('summaryJobs', () => {
  it('adds gathered children as JobSnapshot entries whose source is the parent job', () => {
    const jobs = summaryJobs(syntheticSnapshots(), syntheticRun().gather.childBuilds)
    expect(jobs).toHaveLength(7)
    expect(jobs.at(-1)).toEqual({
      kind: 'JobSnapshot', source: 'Parent_MultiJob', job: 'Child_WDIO', url: 'http://jenkins.test:8080/job/Child_WDIO/', state: 'failed',
      lastBuild: { number: 40, url: 'http://jenkins.test:8080/job/Child_WDIO/40/', timestamp: '2026-11-18T01:00:00Z', building: false, result: 'FAILURE' },
      assessedBuild: { number: 40, url: 'http://jenkins.test:8080/job/Child_WDIO/40/', timestamp: '2026-11-18T01:00:00Z', result: 'FAILURE' },
      olderCompleted: false, notAssessedReason: null,
    })
  })

  it('lists a job in two views once (first view wins) and writes timestamps as ISO UTC', () => {
    const [a, ...rest] = syntheticSnapshots()
    const jobs = summaryJobs([a, ...rest, { ...a, source: 'ViewB' }], [])
    expect(jobs.filter((j) => j.job === a.job)).toHaveLength(1)
    expect(jobs[0].source).toBe('ViewA')
    expect(jobs[0].lastBuild.timestamp).toBe('2026-11-18T01:00:00Z')
  })

  it.each([['UNSTABLE', 'unstable'], ['ABORTED', 'aborted'], ['SUCCESS', 'passed']])('maps child result %s to %s', (result, state) => {
    const child = { job: 'C', source: 'V', parent: 'P#1', build: { number: 1, url: 'http://j.test/job/C/1/', timestamp: 0, result } }
    expect(childSnapshot(child).state).toBe(state)
  })
})

describe('countJobs (contract counts semantics)', () => {
  it('counts the synthetic MultiJob run so overall = the sum and failed + unstable = jobs with TC cases', () => {
    const jobs = summaryJobs(syntheticSnapshots(), syntheticRun().gather.childBuilds)
    expect(countJobs(jobs, syntheticCases())).toEqual({ overall: 7, passed: 1, failed: 2, unstable: 1, notAssessed: 2, running: 1 })
  })

  it('reproduces the example run counts', () => {
    const input = exampleInput()
    expect(countJobs(summaryJobs(input.snapshots, []), input.cases)).toEqual({ overall: 4, passed: 1, failed: 1, unstable: 1, notAssessed: 1, running: 0 })
  })

  // Contract 2026-11-18 (T6): an ENV job-level case is an understood failure → failed, not not assessed.
  it('counts a job whose only case is an ENV job-level case as failed; a NOT ASSESSED one as not assessed', () => {
    const job = (name) => ({ kind: 'JobSnapshot', source: 'V', job: name, state: 'failed', lastBuild: { building: false }, assessedBuild: { number: 9, result: 'FAILURE' }, olderCompleted: false })
    const env = { job: 'M', tcId: 'M#job', decision: { class: 'ENV' } }
    const na = { job: 'N', tcId: 'N#job', decision: { class: 'NOT ASSESSED' } }
    const pending = { job: 'P', tcId: 'P#job', decision: null }
    expect(countJobs([job('M'), job('N'), job('P')], [env, na, pending])).toMatchObject({ failed: 1, notAssessed: 2 })
  })

  it('counts a running job by its older completed build when it has TC cases', () => {
    const running = { kind: 'JobSnapshot', source: 'V', job: 'R', state: 'running', lastBuild: { building: true }, assessedBuild: { number: 4, result: 'FAILURE' }, olderCompleted: true }
    const kase = { job: 'R', tcId: 'TC1', decision: null }
    expect(countJobs([running], [kase])).toMatchObject({ failed: 1, running: 0 })
    expect(countJobs([{ ...running, assessedBuild: { number: 4, result: 'SUCCESS' } }], [])).toMatchObject({ passed: 1 })
  })
})

describe('renderCounts', () => {
  it('renders the pills in ref order, Running only when > 0', () => {
    const counts = { overall: 7, passed: 1, failed: 2, unstable: 1, notAssessed: 2, running: 0 }
    expect(renderCounts(counts)).toBe([
      '<div class="counts">',
      '<div class="pill">Overall <b>7</b> jobs</div>',
      '<div class="pill">Passed <b>1</b></div>',
      '<div class="pill">Failed <b>2</b></div>',
      '<div class="pill">Unstable <b>1</b></div>',
      '<div class="pill">Not assessed <b>2</b></div>',
      '</div>',
    ].join('\n'))
    expect(renderCounts({ ...counts, running: 3 })).toContain('<div class="pill">Running <b>3</b></div>')
  })
})
