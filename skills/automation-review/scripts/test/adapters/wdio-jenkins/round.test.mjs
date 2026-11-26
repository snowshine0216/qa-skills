import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { snapshotFromJenkins } from '../../../lib/adapters/wdio-jenkins/snapshot.mjs'
import { selectRound } from '../../../lib/adapters/wdio-jenkins/round.mjs'

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/rounds-2026-11-26')
const readJson = (name) => JSON.parse(readFileSync(join(DIR, name), 'utf8'))
const PARENTS = readJson('parents.json')
const VERSION = '11.6.1200.0167'
const VIEWS = { CustomAppWebTest: 'customapp', Grid: 'grid', LibraryHome: 'libraryhome', ReportEditor: 'reporteditor', SubscriptionWebTest: 'subscription' }
const snapshotsOf = (view) => snapshotFromJenkins(readJson(`view-${view}.json`), { source: view })
const roundOf = (view, extra = {}) => selectRound({ pipeline: VIEWS[view], snapshots: snapshotsOf(view), parents: PARENTS, ...extra })

const parentKeys = (round) => round.parents.map((p) => `${p.project}#${p.build}`)
const byJob = (list, job) => list.find((e) => e.job === job)
const BUCKETS = ['jobs', 'pending', 'stragglers', 'excluded', 'alreadyReviewed']

describe('selectRound on the 2026-11-26 live fixtures', () => {
  it.each(Object.keys(VIEWS))('%s: version %s, roundId <pipeline>@<version>, every view job in exactly one bucket', (view) => {
    const round = roundOf(view)
    expect(round.platformVersion).toBe(VERSION)
    expect(round.roundId).toBe(`${VIEWS[view]}@${VERSION}`)
    const placed = BUCKETS.flatMap((b) => round[b].map((e) => e.job))
    expect(new Set(placed).size).toBe(placed.length)
    expect([...placed].sort()).toEqual(snapshotsOf(view).map((s) => s.job).sort())
    expect(round.parents.every((p) => p.platformVersion === VERSION)).toBe(true)
  })

  it('Grid: three per-build multijobs are round parents; Dashboard#68 and Xiong#162 children are no-version stragglers', () => {
    const round = roundOf('Grid')
    expect(parentKeys(round)).toEqual(expect.arrayContaining([
      'AGGrid_MultiJob_Perbuild#252', 'NormalGrid_MultiJob_Perbuild#410', 'CompoundGrid_MultiJob_Perbuild#421',
    ]))
    expect(byJob(round.stragglers, 'CopyGroup')).toEqual({ job: 'CopyGroup', parent: 'Dashboard_MultiJob_Perbuild#68', platformVersion: null, reason: 'no-version' })
    expect(byJob(round.stragglers, 'AGGrid_TableView')).toEqual({ job: 'AGGrid_TableView', parent: 'Xiong_Daily_Trigger#162', platformVersion: null, reason: 'no-version' })
    expect(parentKeys(round)).not.toContain('Dashboard_MultiJob_Perbuild#68')
    expect(round.isPending).toBe(false)
  })

  it('Grid: multijobs are excluded and never reviewed; the AGGrid_FitTo hand rebuild stays a round child', () => {
    const round = roundOf('Grid')
    for (const job of ['AGGrid_MultiJob_Perbuild', 'NormalGrid_MultiJob_Perbuild', 'CompoundGrid_MultiJob_Perbuild', 'E2E_MultiJob_Perbuild', 'Dashboard_MultiJob_Perbuild']) {
      expect(byJob(round.excluded, job)).toEqual({ job, reason: 'multijob' })
    }
    expect(byJob(round.jobs, 'AGGrid_FitTo')).toMatchObject({ job: 'AGGrid_FitTo', source: 'Grid', build: 393, parent: 'AGGrid_MultiJob_Perbuild#252', state: 'failed' })
    expect(byJob(round.jobs, 'AGGrid_KeepOutlineState')).toMatchObject({ build: 380, parent: 'AGGrid_MultiJob_Perbuild#252' })
    expect(byJob(round.excluded, 'AGGrid_FitTo')).toBeUndefined()
  })

  it('ReportEditor: #922 and #894 are round parents; the multijob is excluded; the env/root parents feed round children', () => {
    const round = roundOf('ReportEditor')
    expect(parentKeys(round)).toEqual(expect.arrayContaining(['LibraryWeb_Report_MultiJob#922', 'LibraryWeb_Subscription_MultiJob#894']))
    expect(byJob(round.excluded, 'LibraryWeb_Report_MultiJob')).toEqual({ job: 'LibraryWeb_Report_MultiJob', reason: 'multijob' })
    expect(byJob(round.jobs, 'Library_web_report_ExportAdvancedPDFSettings')).toMatchObject({ build: 5, parent: 'TanzuEnvPrepare#2903' })
    for (const job of ['LibraryWeb_Report_DerivedElements', 'LibraryWeb_Report_ReportFilter_Transitions']) {
      expect(byJob(round.jobs, job)).toMatchObject({ parent: 'Tanzu_Report_Env_Upgrade#1755' })
    }
    expect(byJob(round.jobs, 'LibraryWeb_Report_UICheck')).toMatchObject({ build: 738, parent: 'LibraryWeb_Subscription_MultiJob#894', state: 'failed' })
  })

  it('ReportEditor: started-by-hand, disabled and never-built jobs are excluded', () => {
    const round = roundOf('ReportEditor')
    expect(byJob(round.excluded, 'E2E-Tanzu-ReportEditor')).toEqual({ job: 'E2E-Tanzu-ReportEditor', reason: 'no-upstream' })
    expect(byJob(round.excluded, 'LibraryWeb_Report_Formatting')).toEqual({ job: 'LibraryWeb_Report_Formatting', reason: 'disabled' })
    expect(byJob(round.excluded, 'LibraryWeb_Report_ContextualLinking')).toEqual({ job: 'LibraryWeb_Report_ContextualLinking', reason: 'never-built' })
  })

  it('a building root or round parent alone does not make the round pending', () => {
    const round = roundOf('ReportEditor')
    const building = round.parents.filter((p) => p.building).map((p) => p.project)
    expect(building).toEqual(expect.arrayContaining(['TanzuEnvPrepare', 'LibraryWeb_Subscription_MultiJob']))
    expect(round.pending).toEqual([])
    expect(round.isPending).toBe(false)
    expect(roundOf('LibraryHome').isPending).toBe(false)
  })

  it('CustomAppWebTest: children of the unreachable LibraryWeb_Cutomapp_Multijob are unknown-parent stragglers', () => {
    const round = roundOf('CustomAppWebTest')
    expect(byJob(round.stragglers, 'LibraryWeb_PPTAddsin_Pipeline')).toEqual({
      job: 'LibraryWeb_PPTAddsin_Pipeline', parent: 'LibraryWeb_Cutomapp_Multijob#383', platformVersion: null, reason: 'unknown-parent',
    })
    expect(parentKeys(round)).toEqual(expect.arrayContaining(['LibraryWeb_CustomApp_Multijob#891']))
    expect(byJob(round.excluded, 'LibraryWeb_ClientTelemetryTest')).toEqual({ job: 'LibraryWeb_ClientTelemetryTest', reason: 'disabled' })
    expect(byJob(round.excluded, 'LibraryWeb_CustomApp_VizSettings')).toEqual({ job: 'LibraryWeb_CustomApp_VizSettings', reason: 'no-upstream' })
    expect(byJob(round.excluded, 'LibraryWeb_ShareWithACL_Pipeline')).toEqual({ job: 'LibraryWeb_ShareWithACL_Pipeline', reason: 'never-built' })
  })

  it('SubscriptionWebTest: Snapshot_E2E building is pending and the round is pending', () => {
    const round = roundOf('SubscriptionWebTest')
    expect(round.pending).toEqual([{ job: 'Snapshot_E2E', build: 1033, reason: 'building', startedAt: expect.any(Number) }])
    expect(byJob(round.jobs, 'Snapshot_E2E')).toBeUndefined()
    expect(round.isPending).toBe(true)
    expect(round.jobs.map((j) => j.job).sort()).toEqual(['Alert_CreateAlert', 'Snapshot_Report_And_InfoWindow', 'Snapshots_Blade', 'Snapshots_CreationWithoutOpen', 'Snapshots_SendToBackground'])
  })

  it('LibraryHome: all three LibraryHome multijobs and Dashboard_Authoring#894 are round parents', () => {
    const round = roundOf('LibraryHome')
    expect(parentKeys(round)).toEqual(expect.arrayContaining([
      'LibraryHome_54nav_MultiJob#77', 'LibraryHome_yfwtn_MultiJob#79', 'LibraryHome_u6btx_MultiJob#80', 'Dashboard_Authoring_MultiJob#894',
    ]))
    expect(round.excluded.filter((e) => e.reason === 'multijob').map((e) => e.job).sort())
      .toEqual(['LibraryHome_54nav_MultiJob', 'LibraryHome_u6btx_MultiJob', 'LibraryHome_yfwtn_MultiJob'])
  })

  it('builds reviewed by an earlier run go to alreadyReviewed, not jobs', () => {
    const reviewed = [{ job: 'AGGrid_FitTo', build: 393 }, { job: 'AGGrid_Format', build: 399 }]
    const round = roundOf('Grid', { reviewed })
    expect(round.alreadyReviewed).toEqual([{ job: 'AGGrid_FitTo', build: 393 }])
    expect(byJob(round.jobs, 'AGGrid_FitTo')).toBeUndefined()
    expect(byJob(round.jobs, 'AGGrid_Format')).toMatchObject({ build: 400 })
  })

  it('a job listed in two views of the pipeline is placed once (first view wins)', () => {
    const snapshots = [...snapshotsOf('ReportEditor'), ...snapshotsOf('SubscriptionWebTest'), ...snapshotsOf('ReportEditor')]
    const round = selectRound({ pipeline: 'p', snapshots, parents: PARENTS })
    const placed = BUCKETS.flatMap((b) => round[b].map((e) => e.job))
    expect(new Set(placed).size).toBe(placed.length)
    expect(byJob(round.jobs, 'Alert_CreateAlert').source).toBe('SubscriptionWebTest')
  })

  it('returns a deeply frozen result', () => {
    const round = roundOf('Grid')
    expect(Object.isFrozen(round)).toBe(true)
    expect(Object.isFrozen(round.jobs)).toBe(true)
    expect(Object.isFrozen(round.jobs[0])).toBe(true)
    expect(Object.isFrozen(round.parents[0])).toBe(true)
  })
})

const T = 1_000_000
const snap = (job, { cause, number = 10, building = false, result = 'SUCCESS', inQueue = false, buildable = true, color = 'blue' } = {}) =>
  snapshotFromJenkins({
    jobs: [{
      name: job, url: `u/${job}/`, color, buildable, inQueue,
      lastBuild: { number, url: `u/${job}/${number}/`, result: building ? null : result, timestamp: T + number, building, causes: cause ? [{ upstreamProject: cause[0], upstreamBuild: cause[1] }] : [] },
      lastCompletedBuild: building ? null : { number, url: `u/${job}/${number}/`, result, timestamp: T + number },
    }],
  }, { source: 'V' })[0]
const parent = (number, platformVersion, building = false) => ({ number, building, timestamp: T, result: building ? null : 'SUCCESS', platformVersion })

describe('selectRound: synthetic rules', () => {
  it('the newest parent version forms the round; a parent at an older version makes its children other-version stragglers', () => {
    const round = selectRound({
      pipeline: 'p',
      snapshots: [snap('A', { cause: ['M1', 5] }), snap('B', { cause: ['M2', 9] })],
      parents: { M1: parent(5, '11.10.0'), M2: parent(9, '11.9.9') },
    })
    expect(round.platformVersion).toBe('11.10.0')
    expect(round.jobs.map((j) => j.job)).toEqual(['A'])
    expect(round.stragglers).toEqual([{ job: 'B', parent: 'M2#9', platformVersion: '11.9.9', reason: 'other-version' }])
  })

  it('a child pointing at an older build of a building round parent is awaiting (pending); of a finished one, old-parent', () => {
    const snapshots = [snap('A', { cause: ['M', 4] })]
    const building = selectRound({ pipeline: 'p', snapshots, parents: { M: parent(5, '1.0', true) } })
    expect(building.pending).toEqual([{ job: 'A', build: null, reason: 'awaiting', startedAt: null }])
    expect(building.isPending).toBe(true)
    const finished = selectRound({ pipeline: 'p', snapshots, parents: { M: parent(5, '1.0') } })
    expect(finished.stragglers).toEqual([{ job: 'A', parent: 'M#4', platformVersion: null, reason: 'old-parent' }])
    expect(finished.isPending).toBe(false)
  })

  it('awaiting wins even when the older parent build is known to carry another version', () => {
    const round = selectRound({
      pipeline: 'p',
      snapshots: [snap('A', { cause: ['M', 4] })],
      parents: { M: parent(5, '1.1', true) },
      recentParents: { M: [{ number: 4, platformVersion: '1.0', building: false, timestamp: T }] },
    })
    expect(round.pending).toEqual([{ job: 'A', build: null, reason: 'awaiting', startedAt: null }])
    expect(round.stragglers).toEqual([])
  })

  it('a child of an older same-version build of a round parent (multijob re-run) stays in the round', () => {
    const round = selectRound({
      pipeline: 'p',
      snapshots: [snap('A', { cause: ['M', 4], result: 'FAILURE' })],
      parents: { M: parent(5, '1.1') },
      recentParents: { M: [{ number: 4, platformVersion: '1.1', building: false, timestamp: T }] },
    })
    expect(round.jobs).toEqual([{ job: 'A', source: 'V', parent: 'M#4', build: 10, state: 'failed' }])
  })

  it('a queued child of a round parent project is pending queued', () => {
    const round = selectRound({ pipeline: 'p', snapshots: [snap('A', { cause: ['M', 4], inQueue: true })], parents: { M: parent(5, '1.0') } })
    expect(round.pending).toEqual([{ job: 'A', build: null, reason: 'queued', startedAt: null }])
  })

  it('no parent version: no round id, children are no-version stragglers', () => {
    const round = selectRound({ pipeline: 'p', snapshots: [snap('A', { cause: ['M', 5] })], parents: { M: parent(5, null) } })
    expect(round.roundId).toBeNull()
    expect(round.platformVersion).toBeNull()
    expect(round.parents).toEqual([])
    expect(round.stragglers).toEqual([{ job: 'A', parent: 'M#5', platformVersion: null, reason: 'no-version' }])
  })

  it('a parent project missing from the parents map is unknown-parent', () => {
    const round = selectRound({ pipeline: 'p', snapshots: [snap('A', { cause: ['Gone', 1] })], parents: {} })
    expect(round.stragglers).toEqual([{ job: 'A', parent: 'Gone#1', platformVersion: null, reason: 'unknown-parent' }])
  })

  it('a job named like a multijob is excluded even with no children in the view', () => {
    const round = selectRound({ pipeline: 'p', snapshots: [snap('Some_Multi_Job', { cause: ['M', 5] })], parents: { M: parent(5, '1.0') } })
    expect(round.excluded).toEqual([{ job: 'Some_Multi_Job', reason: 'multijob' }])
  })

  it('a requested older version takes round parents from recentParents and child builds from recent', () => {
    const snapshots = [snap('A', { cause: ['M', 7], number: 30 }), snap('B', { cause: ['M', 7], number: 40 }), snap('C', { cause: ['M', 6], number: 50 })]
    const round = selectRound({
      pipeline: 'grid',
      snapshots,
      parents: { M: parent(7, '11.6.1200.0167') },
      recentParents: { M: [{ number: 7, platformVersion: '11.6.1200.0167', building: false, timestamp: T + 7 }, { number: 6, platformVersion: '11.6.1200.0162', building: false, timestamp: T + 6 }] },
      recent: {
        A: [
          { number: 30, building: false, result: 'FAILURE', timestamp: 3, causes: [{ upstreamProject: 'M', upstreamBuild: 7 }] },
          { number: 29, building: false, result: 'FAILURE', timestamp: 2, causes: [{ upstreamProject: 'M', upstreamBuild: 6 }, { upstreamProject: 'A', upstreamBuild: 28 }] },
          { number: 28, building: false, result: 'SUCCESS', timestamp: 1, causes: [{ upstreamProject: 'M', upstreamBuild: 6 }] },
        ],
      },
      platformVersion: '11.6.1200.0162',
    })
    expect(round.roundId).toBe('grid@11.6.1200.0162')
    expect(round.parents).toEqual([{ project: 'M', build: 6, building: false, startedAt: T + 6, platformVersion: '11.6.1200.0162' }])
    expect(round.jobs).toEqual([
      { job: 'A', source: 'V', parent: 'M#6', build: 29, state: 'failed' },
      { job: 'C', source: 'V', parent: 'M#6', build: 50, state: 'passed' },
    ])
    expect(round.stragglers).toEqual([{ job: 'B', parent: 'M#7', platformVersion: '11.6.1200.0167', reason: 'other-version' }])
  })

  it('does not mutate its inputs', () => {
    const parents = Object.freeze({ M: Object.freeze(parent(5, '1.0')) })
    const snapshots = Object.freeze([snap('A', { cause: ['M', 5] })])
    const reviewed = Object.freeze([Object.freeze({ job: 'X', build: 1 })])
    expect(() => selectRound({ pipeline: 'p', snapshots, parents, reviewed })).not.toThrow()
  })
})

describe('selectRound with the self-test fixture Jenkins', async () => {
  const { FIXTURE_PARENT, FIXTURE_PARENT_BUILD, FIXTURE_VERSION, VIEW, fakeJenkins } = await import('../../../lib/selftest/fixtureIo.mjs')

  it('the fake multijob carries the fixture version; any other parent is a 404; recent builds are the lastBuild with its cause', async () => {
    const jenkins = fakeJenkins()
    expect(await jenkins.parentBuild(FIXTURE_PARENT, FIXTURE_PARENT_BUILD)).toMatchObject({ number: FIXTURE_PARENT_BUILD, platformVersion: FIXTURE_VERSION })
    await expect(jenkins.parentBuild('Any_MultiJob', 1)).rejects.toMatchObject({ kind: 'http', httpStatus: 404 })
    expect(await jenkins.recentBuilds('Menubar')).toEqual([{ number: 1031, building: false, result: 'FAILURE', timestamp: expect.any(Number), causes: [{ upstreamProject: FIXTURE_PARENT, upstreamBuild: FIXTURE_PARENT_BUILD }] }])
    expect(await jenkins.recentBuilds('Formatting')).toEqual([])
  })

  it('its jobs point at the fixture multijob: a round forms, the failing jobs are round jobs, the multijob is no job of the view', () => {
    const jenkins = { [FIXTURE_PARENT]: { number: FIXTURE_PARENT_BUILD, building: false, timestamp: 1, result: 'FAILURE', platformVersion: FIXTURE_VERSION } }
    const round = selectRound({ pipeline: 'reporteditor', snapshots: snapshotFromJenkins(VIEW, { source: 'ReportEditor' }), parents: jenkins })
    expect(round.roundId).toBe(`reporteditor@${FIXTURE_VERSION}`)
    expect(round.jobs.map((j) => [j.job, j.state])).toEqual([
      ['LibraryWeb_Report_DerivedElements', 'failed'], ['Menubar', 'failed'], ['Unreadable', 'unstable'], ['Green', 'passed'],
    ])
    expect(round.excluded).toEqual([{ job: 'Formatting', reason: 'disabled' }])
  })
})
