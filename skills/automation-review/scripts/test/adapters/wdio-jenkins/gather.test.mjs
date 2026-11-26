import { describe, it, expect } from 'vitest'
import { consoleFile, snapshotViews, gatherJob, gatherRun } from '../../../lib/adapters/wdio-jenkins/gather.mjs'

const J = 'http://jenkins.test:8080/job'
const done = (number, result) => ({ number, url: `${J}/x/${number}/`, result, timestamp: 1_700_000_000_000 + number })

const snap = (job, state, assessed, extra = {}) => ({
  kind: 'JobSnapshot', source: 'LibraryHome', job, url: `${J}/${job}/`, state,
  lastBuild: assessed ? { ...assessed, building: false } : null, assessedBuild: assessed, olderCompleted: false, notAssessedReason: null, ...extra,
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

describe('gatherRun (the round\'s refs; a multijob is never gathered)', () => {
  const RUN = '/data/run'
  const ref = (job, n) => ({ job, source: 'LibraryHome', parent: null, roundParent: 'Mj#9', build: { number: n, url: `${J}/${job}/${n}/`, result: 'FAILURE', timestamp: 1 } })
  const parentConsole = 'Build ChildFail #40 completed: FAILURE\nFailed to trigger build of ChildX'
  const io = fakeIo({ consoles: { 'Failed#2': 'console of Failed', 'Broken#3': new Error('jenkins console exited 10') } })

  it('saves each ref\'s console under evidence/_consoles and returns raw failures in order', async () => {
    const { raws } = await gatherRun([ref('Failed', 2), ref('Broken', 3)], { sources: [] }, io, RUN)
    expect(raws.map((r) => [r.job, r.build.number, r.consolePath, r.parent])).toEqual([
      ['Failed', 2, 'evidence/_consoles/Failed_2.txt', null],
      ['Broken', 3, null, null],
    ])
    expect(io.files.get(`${RUN}/evidence/_consoles/Failed_2.txt`)).toBe('console of Failed')
    expect(raws[1]).toMatchObject({ consoleText: null, consoleError: 'jenkins console exited 10' })
  })

  it('does not discover children from a console: children and triggerFailures stay empty', async () => {
    const io2 = fakeIo({ consoles: { 'Mj#9': parentConsole } })
    const out = await gatherRun([ref('Mj', 9)], { sources: [] }, io2, RUN)
    expect(out.children).toEqual([])
    expect(out.triggerFailures).toEqual([])
    expect(io2.calls.filter((c) => c[0] === 'console')).toEqual([['console', 'Mj', 9]])
  })

  it('fetches nothing for an empty round', async () => {
    const io2 = fakeIo({})
    expect((await gatherRun([], { sources: [] }, io2, RUN)).raws).toEqual([])
    expect(io2.calls).toEqual([])
  })
})
