import { describe, it, expect } from 'vitest'
import { snapshotFromJenkins } from '../../../lib/adapters/wdio-jenkins/snapshot.mjs'

const BASE = 'http://j/job'

function build(number, result, extra = {}) {
  return { number, url: `${BASE}/J/${number}/`, result, timestamp: 1000 + number, ...extra }
}

function job(fields) {
  return { name: 'J', url: `${BASE}/J/`, color: 'blue', buildable: true, lastBuild: null, lastCompletedBuild: null, ...fields }
}

function one(fields, source = 'ReportEditor') {
  return snapshotFromJenkins({ view: 'ReportEditor', jobs: [job(fields)] }, { source })[0]
}

function completed(result, color) {
  return one({ color, lastBuild: build(7, result, { building: false }), lastCompletedBuild: build(7, result) })
}

describe('snapshotFromJenkins: assessed results', () => {
  it.each([
    ['SUCCESS', 'blue', 'passed'],
    ['FAILURE', 'red', 'failed'],
    ['UNSTABLE', 'yellow', 'unstable'],
    ['ABORTED', 'aborted', 'aborted'],
  ])('%s → %s', (result, color, state) => {
    expect(completed(result, color)).toEqual({
      kind: 'JobSnapshot',
      source: 'ReportEditor',
      job: 'J',
      url: `${BASE}/J/`,
      state,
      lastBuild: { number: 7, url: `${BASE}/J/7/`, timestamp: 1007, building: false, result, causes: [] },
      assessedBuild: { number: 7, url: `${BASE}/J/7/`, timestamp: 1007, result },
      olderCompleted: false,
      notAssessedReason: null,
      inQueue: false,
      buildable: true,
    })
  })
})

describe('snapshotFromJenkins: running', () => {
  it('a building lastBuild is running and assesses the older completed build', () => {
    const snap = one({
      color: 'red_anime',
      lastBuild: build(12, null, { building: true }),
      lastCompletedBuild: build(11, 'FAILURE'),
    })
    expect(snap.state).toBe('running')
    expect(snap.lastBuild).toEqual({ number: 12, url: `${BASE}/J/12/`, timestamp: 1012, building: true, result: null, causes: [] })
    expect(snap.assessedBuild).toEqual({ number: 11, url: `${BASE}/J/11/`, timestamp: 1011, result: 'FAILURE' })
    expect(snap.olderCompleted).toBe(true)
    expect(snap.notAssessedReason).toBeNull()
  })

  it('a first-ever running build has no assessed build', () => {
    const snap = one({ color: 'notbuilt_anime', lastBuild: build(1, null, { building: true }) })
    expect(snap.state).toBe('running')
    expect(snap.assessedBuild).toBeNull()
    expect(snap.olderCompleted).toBe(false)
    expect(snap.notAssessedReason).toBe('no completed build')
  })
})

describe('snapshotFromJenkins: not assessed', () => {
  it('notbuilt without a completed build', () => {
    const snap = one({ color: 'notbuilt' })
    expect(snap).toMatchObject({ state: 'not-built', lastBuild: null, assessedBuild: null, olderCompleted: false, notAssessedReason: 'notbuilt' })
  })

  it('disabled without a completed build', () => {
    const snap = one({ color: 'disabled', buildable: false })
    expect(snap).toMatchObject({ state: 'disabled', assessedBuild: null, olderCompleted: false, notAssessedReason: 'disabled' })
  })

  it('disabled with a completed build keeps the assessed build', () => {
    const snap = completed('FAILURE', 'disabled')
    expect(snap.state).toBe('disabled')
    expect(snap.assessedBuild).toEqual({ number: 7, url: `${BASE}/J/7/`, timestamp: 1007, result: 'FAILURE' })
    expect(snap.notAssessedReason).toBe('disabled')
  })

  it('no completed build and an ordinary color', () => {
    expect(one({ color: 'grey' })).toMatchObject({ state: 'not-built', notAssessedReason: 'no completed build' })
  })

  it('a completed NOT_BUILT result is not-built', () => {
    expect(completed('NOT_BUILT', 'notbuilt')).toMatchObject({ state: 'not-built', notAssessedReason: 'notbuilt' })
  })
})

describe('snapshotFromJenkins: shape', () => {
  it('returns frozen snapshots with frozen builds', () => {
    const snaps = snapshotFromJenkins({ jobs: [job({ lastBuild: build(2, 'SUCCESS'), lastCompletedBuild: build(2, 'SUCCESS') })] }, { source: 'V' })
    expect(Object.isFrozen(snaps)).toBe(true)
    expect(Object.isFrozen(snaps[0])).toBe(true)
    expect(Object.isFrozen(snaps[0].lastBuild)).toBe(true)
    expect(Object.isFrozen(snaps[0].assessedBuild)).toBe(true)
  })

  it('falls back to the view name when no source is given', () => {
    expect(snapshotFromJenkins({ view: 'LibraryHome', jobs: [job({})] })[0].source).toBe('LibraryHome')
  })

  it('accepts raw Jenkins bodies (extra fields, missing building) without mutating them', () => {
    const raw = Object.freeze({
      _class: 'hudson.model.ListView',
      jobs: Object.freeze([Object.freeze({ _class: 'x', name: 'R', url: 'u', color: 'blue', lastBuild: Object.freeze({ _class: 'b', number: 3, url: 'b3', result: 'SUCCESS', timestamp: 9 }), lastCompletedBuild: Object.freeze({ _class: 'b', number: 3, url: 'b3', result: 'SUCCESS', timestamp: 9 }) })]),
    })
    const [snap] = snapshotFromJenkins(raw, { source: 'V' })
    expect(snap.lastBuild).toEqual({ number: 3, url: 'b3', timestamp: 9, building: false, result: 'SUCCESS', causes: [] })
    expect(snap.state).toBe('passed')
  })

  it('an empty or missing job list yields no snapshots', () => {
    expect(snapshotFromJenkins({ jobs: [] }, { source: 'V' })).toEqual([])
    expect(snapshotFromJenkins(null, { source: 'V' })).toEqual([])
  })

  it('running implies a building lastBuild and olderCompleted when assessed', () => {
    const snaps = snapshotFromJenkins({
      jobs: [
        job({ color: 'blue_anime', lastBuild: build(5, null, { building: true }), lastCompletedBuild: build(4, 'SUCCESS') }),
        job({ color: 'red', lastBuild: build(5, 'FAILURE', { building: false }), lastCompletedBuild: build(5, 'FAILURE') }),
      ],
    }, { source: 'V' })
    for (const s of snaps.filter(x => x.state === 'running')) {
      expect(s.lastBuild.building).toBe(true)
      expect(s.olderCompleted).toBe(s.assessedBuild !== null)
    }
    expect(snaps.map(s => s.state)).toEqual(['running', 'failed'])
  })
})

describe('snapshotFromJenkins: round inputs (upstream causes, queue, buildable)', () => {
  const causes = [{ upstreamProject: 'AGGrid_MultiJob_Perbuild', upstreamBuild: 252 }, { upstreamProject: 'AGGrid_FitTo', upstreamBuild: 392 }]

  it('carries view-snapshot causes through in order', () => {
    const snap = one({ inQueue: true, lastBuild: build(393, 'FAILURE', { building: false, causes }), lastCompletedBuild: build(393, 'FAILURE') })
    expect(snap.lastBuild.causes).toEqual(causes)
    expect(snap.inQueue).toBe(true)
    expect(Object.isFrozen(snap.lastBuild.causes)).toBe(true)
  })

  it('derives causes from a raw api body, keeping only upstream ones', () => {
    const actions = [{ causes: [causes[0], { userId: 'u' }] }, {}, { causes: [causes[1]] }]
    const snap = one({ lastBuild: build(393, 'FAILURE', { building: false, actions }), lastCompletedBuild: build(393, 'FAILURE') })
    expect(snap.lastBuild.causes).toEqual(causes)
  })

  it('buildable false is kept; missing buildable and inQueue default to null and false', () => {
    expect(one({ buildable: false, color: 'disabled' }).buildable).toBe(false)
    const raw = snapshotFromJenkins({ jobs: [{ name: 'R', color: 'blue' }] }, { source: 'V' })[0]
    expect(raw).toMatchObject({ buildable: null, inQueue: false })
  })
})
