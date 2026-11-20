import { describe, it, expect } from 'vitest'
import { selectJobs, consoleFile, snapshotViews, gatherJob, gatherRun, coveredJobs, coveredByOthers } from '../../../lib/adapters/wdio-jenkins/gather.mjs'

const J = 'http://jenkins.test:8080/job'
const done = (number, result) => ({ number, url: `${J}/x/${number}/`, result, timestamp: 1_700_000_000_000 + number })

const snap = (job, state, assessed, extra = {}) => ({
  kind: 'JobSnapshot', source: 'LibraryHome', job, url: `${J}/${job}/`, state,
  lastBuild: assessed ? { ...assessed, building: false } : null, assessedBuild: assessed, olderCompleted: false, notAssessedReason: null, ...extra,
})

describe('selectJobs', () => {
  it('selects by assessedBuild.result, not by state', () => {
    const jobs = [
      snap('Passed', 'passed', done(1, 'SUCCESS')),
      snap('Failed', 'failed', done(2, 'FAILURE')),
      snap('Unstable', 'unstable', done(3, 'UNSTABLE')),
      snap('Aborted', 'aborted', done(4, 'ABORTED')),
      snap('RunningAfterFailure', 'running', done(5, 'FAILURE'), { olderCompleted: true, lastBuild: { number: 6, building: true } }),
      snap('RunningAfterPass', 'running', done(7, 'SUCCESS'), { olderCompleted: true }),
      snap('NotBuilt', 'not-built', null, { notAssessedReason: 'notbuilt' }),
      snap('Disabled', 'disabled', done(8, 'FAILURE'), { notAssessedReason: 'disabled' }),
    ]
    expect(selectJobs(jobs).map((s) => s.job)).toEqual(['Failed', 'Unstable', 'Aborted', 'RunningAfterFailure'])
  })

  it('selects a job listed in two views once (first view wins)', () => {
    const jobs = [snap('Shared', 'failed', done(2, 'FAILURE')), { ...snap('Shared', 'failed', done(2, 'FAILURE')), source: 'CustomAppWebTest' }]
    expect(selectJobs(jobs).map((s) => s.source)).toEqual(['LibraryHome'])
  })
})

describe('consoleFile', () => {
  it('is evidence/_consoles/<job>_<n>.txt with a safe job name', () => {
    expect(consoleFile('LibraryWeb_Report_DerivedElements', 23)).toBe('evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt')
    expect(consoleFile('../Evil Job', 1)).toBe('evidence/_consoles/___Evil_Job_1.txt')
  })
})

const fakeIo = ({ views = {}, consoles = {}, builds = {} }) => {
  const calls = []
  const files = new Map()
  return {
    calls,
    files,
    jenkins: {
      viewSnapshot: async (view) => { calls.push(['viewSnapshot', view]); return views[view] },
      console: async (job, n) => {
        calls.push(['console', job, n])
        const text = consoles[`${job}#${n}`]
        if (text instanceof Error) throw text
        return text
      },
      build: async (job, n) => { calls.push(['build', job, n]); return builds[`${job}#${n}`] },
    },
    fs: { writeText: async (path, text) => { files.set(path, text) } },
  }
}

describe('gatherJob', () => {
  const ref = { job: 'Reset_WDIO', source: null, parent: null, build: { number: 54, result: null } }

  it('records the failure kind of a console that cannot be read (a console Jenkins discarded)', async () => {
    const discarded = Object.assign(new Error('jenkins console Reset_WDIO#54 failed (HTTP 404)'), { kind: 'discarded', httpStatus: 404 })
    const raw = await gatherJob(ref, fakeIo({ consoles: { 'Reset_WDIO#54': discarded } }), '/run')
    expect(raw).toEqual({ ...ref, consolePath: null, consoleText: null, consoleError: 'jenkins console Reset_WDIO#54 failed (HTTP 404)', consoleErrorKind: 'discarded' })
  })

  it('an error without a kind records consoleErrorKind null', async () => {
    const raw = await gatherJob(ref, fakeIo({ consoles: { 'Reset_WDIO#54': new Error('boom') } }), '/run')
    expect(raw).toMatchObject({ consoleError: 'boom', consoleErrorKind: null })
  })
})

describe('snapshotViews', () => {
  it('snapshots each source view through io and tags the view name', async () => {
    const io = fakeIo({ views: { A: { view: 'A', jobs: [{ name: 'a1', url: `${J}/a1/`, color: 'red', lastBuild: { ...done(1, 'FAILURE'), building: false }, lastCompletedBuild: done(1, 'FAILURE') }] }, B: { view: 'B', jobs: [] } } })
    const out = await snapshotViews({ sources: [{ kind: 'jenkins-view', name: 'A' }, { kind: 'jenkins-view', name: 'B' }] }, io)
    expect(out.map((s) => [s.source, s.job, s.state])).toEqual([['A', 'a1', 'failed']])
    expect(io.calls).toEqual([['viewSnapshot', 'A'], ['viewSnapshot', 'B']])
  })
})

describe('gatherRun', () => {
  const RUN = '/data/run'
  const parentConsole = [
    'Build ChildFail #40 completed: FAILURE',
    'Build ChildPass #41 completed: SUCCESS',
    'Build Failed #2 completed: FAILURE',
    'Build ChildFail #40 completed: FAILURE',
    'Failed to trigger build of ChildX',
  ].join('\n')

  const snapshots = [
    snap('Parent', 'failed', done(9, 'FAILURE')),
    snap('Failed', 'failed', done(2, 'FAILURE')),
    snap('Broken', 'failed', done(3, 'FAILURE')),
    snap('Passed', 'passed', done(1, 'SUCCESS')),
  ]
  const io = fakeIo({
    consoles: { 'Parent#9': parentConsole, 'Failed#2': 'console of Failed', 'Broken#3': new Error('jenkins console exited 10'), 'ChildFail#40': 'child console' },
    builds: { 'ChildFail#40': { number: 40, url: `${J}/ChildFail/40/`, result: 'FAILURE', timestamp: 1_700_000_000_040 } },
  })
  const result = gatherRun(snapshots, { sources: [] }, io, RUN)

  it('saves each selected console under evidence/_consoles and returns raw failures', async () => {
    const { raws } = await result
    expect(raws.map((r) => [r.job, r.build.number, r.consolePath, r.parent])).toEqual([
      ['Parent', 9, 'evidence/_consoles/Parent_9.txt', null],
      ['Failed', 2, 'evidence/_consoles/Failed_2.txt', null],
      ['Broken', 3, null, null],
      ['ChildFail', 40, 'evidence/_consoles/ChildFail_40.txt', 'Parent#9'],
    ])
    expect(io.files.get(`${RUN}/evidence/_consoles/Failed_2.txt`)).toBe('console of Failed')
  })

  it('records a console fetch failure on the raw failure instead of throwing', async () => {
    const broken = (await result).raws.find((r) => r.job === 'Broken')
    expect(broken).toMatchObject({ consoleText: null, consoleError: 'jenkins console exited 10' })
  })

  it('gathers a failed MultiJob child once, skipping children already gathered from a view', async () => {
    const { children } = await result
    expect(children).toEqual([
      { job: 'ChildFail', number: 40, parent: 'Parent#9', gathered: true },
      { job: 'Failed', number: 2, parent: 'Parent#9', gathered: false, skipped: 'job is in a source view' },
    ])
    expect(io.calls.filter((c) => c[0] === 'console' && c[1] === 'ChildFail')).toHaveLength(1)
  })

  it('records trigger failures on the parent', async () => {
    expect((await result).triggerFailures).toEqual([{ job: 'Parent', build: 9, text: 'Failed to trigger build of ChildX', line: 5 }])
  })

  it('takes the child source view from its parent', async () => {
    expect((await result).raws.at(-1).source).toBe('LibraryHome')
  })

  // Owner practice (10-26 afternoon page): children reviewed by another profile are listed, not re-reviewed.
  it('lists, without gathering, a failed child that another profile reviews', async () => {
    const io2 = fakeIo({ consoles: { 'Parent#9': parentConsole, 'Failed#2': 'x', 'Broken#3': 'y' } })
    const covered = new Map([['ChildFail', 'reporteditor']])
    const { raws, children } = await gatherRun(snapshots, { sources: [] }, io2, RUN, covered)
    expect(children[0]).toEqual({ job: 'ChildFail', number: 40, parent: 'Parent#9', gathered: false, skipped: 'reviewed in profile reporteditor' })
    expect(raws.map((r) => r.job)).not.toContain('ChildFail')
    expect(io2.calls.some((c) => c[1] === 'ChildFail')).toBe(false)
  })
})

describe('coveredByOthers', () => {
  const view = (name, job) => ({ view: name, jobs: [{ name: job, url: `${J}/${job}/`, color: 'blue', lastBuild: { ...done(1, 'SUCCESS'), building: false }, lastCompletedBuild: done(1, 'SUCCESS') }] })

  it('snapshots other profiles on the same CI and maps their jobs', async () => {
    const io = fakeIo({ views: { ReportEditor: view('ReportEditor', 'UICheck') } })
    const others = [{ id: 'reporteditor', ci: 'web_dossier_ci', sources: [{ kind: 'jenkins-view', name: 'ReportEditor' }] },
      { id: 'android', ci: 'android_ci', sources: [{ kind: 'jenkins-view', name: 'Mobile' }] }]
    const { covered, warnings } = await coveredByOthers({ ci: 'web_dossier_ci' }, others, io)
    expect([...covered]).toEqual([['UICheck', 'reporteditor']])
    expect(io.calls).toEqual([['viewSnapshot', 'ReportEditor']])
    expect(warnings).toEqual([])
  })

  it('treats an unreadable other profile as covering nothing and warns', async () => {
    const io = fakeIo({ views: {} })
    const others = [{ id: 'reporteditor', ci: 'web_dossier_ci', sources: [{ kind: 'jenkins-view', name: 'ReportEditor' }] }]
    const { covered, warnings } = await coveredByOthers({ ci: 'web_dossier_ci' }, others, io)
    expect(covered.size).toBe(0)
    expect(warnings[0]).toMatch(/^coverage: profile reporteditor not read/)
  })
})

describe('coveredJobs', () => {
  it('maps each job in another profile’s views to that profile (first profile wins)', () => {
    const map = coveredJobs([
      { profileId: 'reporteditor', snapshots: [snap('UICheck', 'failed', done(1, 'FAILURE')), snap('Theme', 'passed', done(2, 'SUCCESS'))] },
      { profileId: 'other', snapshots: [snap('UICheck', 'failed', done(1, 'FAILURE'))] },
    ])
    expect([...map]).toEqual([['UICheck', 'reporteditor'], ['Theme', 'reporteditor']])
  })
})
