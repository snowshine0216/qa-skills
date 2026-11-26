import { describe, it, expect } from 'vitest'
import {
  VIEW_SNAPSHOT_TREE,
  viewSnapshotPath,
  normalizeViewSnapshot,
} from '../../lib/view-snapshot/viewSnapshot.mjs'

describe('VIEW_SNAPSHOT_TREE', () => {
  it('requests inQueue, lastBuild with building and upstream causes, and lastCompletedBuild', () => {
    expect(VIEW_SNAPSHOT_TREE).toBe(
      'jobs[name,url,color,buildable,inQueue,'
      + 'lastBuild[number,url,result,timestamp,building,actions[causes[upstreamProject,upstreamBuild]]],'
      + 'lastCompletedBuild[number,url,result,timestamp]]',
    )
  })
})

describe('viewSnapshotPath', () => {
  it('builds the view api path with the tree query', () => {
    expect(viewSnapshotPath('ReportEditor'))
      .toBe(`/view/ReportEditor/api/json?tree=${VIEW_SNAPSHOT_TREE}`)
  })

  it('encodes the raw view name', () => {
    expect(viewSnapshotPath('Report Editor/A')).toMatch(/^\/view\/Report%20Editor%2FA\/api\/json\?tree=/)
  })
})

const running = {
  _class: 'hudson.model.FreeStyleProject',
  name: 'Job_A',
  url: 'http://j/job/Job_A/',
  color: 'red_anime',
  buildable: true,
  inQueue: false,
  lastBuild: {
    _class: 'x', number: 12, url: 'http://j/job/Job_A/12/', result: null, timestamp: 1700, building: true,
    actions: [{ _class: 'c', causes: [{ _class: 'u', upstreamProject: 'Multi_A', upstreamBuild: 7 }] }],
  },
  lastCompletedBuild: { _class: 'x', number: 11, url: 'http://j/job/Job_A/11/', result: 'FAILURE', timestamp: 1600 },
}

describe('normalizeViewSnapshot', () => {
  it('keeps only the requested fields and the view name', () => {
    expect(normalizeViewSnapshot('ReportEditor', { _class: 'v', jobs: [running] })).toEqual({
      view: 'ReportEditor',
      jobs: [{
        name: 'Job_A',
        url: 'http://j/job/Job_A/',
        color: 'red_anime',
        buildable: true,
        inQueue: false,
        lastBuild: {
          number: 12, url: 'http://j/job/Job_A/12/', result: null, timestamp: 1700, building: true,
          causes: [{ upstreamProject: 'Multi_A', upstreamBuild: 7 }],
        },
        lastCompletedBuild: { number: 11, url: 'http://j/job/Job_A/11/', result: 'FAILURE', timestamp: 1600 },
      }],
    })
  })

  it('maps missing builds and fields to null', () => {
    const job = { name: 'New', url: 'http://j/job/New/', color: 'notbuilt', lastBuild: null }
    expect(normalizeViewSnapshot('V', { jobs: [job] }).jobs[0]).toEqual({
      name: 'New',
      url: 'http://j/job/New/',
      color: 'notbuilt',
      buildable: null,
      inQueue: false,
      lastBuild: null,
      lastCompletedBuild: null,
    })
  })

  it('defaults building to false and result to null on a partial build', () => {
    const job = { name: 'P', lastBuild: { number: 3, url: 'u', timestamp: 5 } }
    expect(normalizeViewSnapshot('V', { jobs: [job] }).jobs[0].lastBuild)
      .toEqual({ number: 3, url: 'u', result: null, timestamp: 5, building: false, causes: [] })
  })

  it('keeps only upstream causes, in order, across actions; drops user/timer causes and empty actions', () => {
    const lastBuild = {
      number: 393, url: 'u', timestamp: 5, building: false, result: 'FAILURE',
      actions: [
        { causes: [{ upstreamProject: 'AGGrid_MultiJob_Perbuild', upstreamBuild: 252 }, { userId: 'x' }] },
        {},
        { causes: [{ upstreamProject: 'AGGrid_FitTo', upstreamBuild: 392, upstreamUrl: 'job/AGGrid_FitTo/' }] },
      ],
    }
    expect(normalizeViewSnapshot('V', { jobs: [{ name: 'F', lastBuild }] }).jobs[0].lastBuild.causes).toEqual([
      { upstreamProject: 'AGGrid_MultiJob_Perbuild', upstreamBuild: 252 },
      { upstreamProject: 'AGGrid_FitTo', upstreamBuild: 392 },
    ])
  })

  it('causes are [] when actions are missing or malformed', () => {
    const lastBuild = { number: 1, actions: [null, { causes: null }, { causes: [{}] }] }
    expect(normalizeViewSnapshot('V', { jobs: [{ name: 'T', lastBuild }] }).jobs[0].lastBuild.causes).toEqual([])
  })

  it('inQueue is true only when Jenkins says so', () => {
    const jobs = [{ name: 'Q', inQueue: true }, { name: 'N', inQueue: 'yes' }]
    expect(normalizeViewSnapshot('V', { jobs }).jobs.map((j) => j.inQueue)).toEqual([true, false])
  })

  it('returns an empty job list for a missing or non-object body', () => {
    expect(normalizeViewSnapshot('V', null)).toEqual({ view: 'V', jobs: [] })
    expect(normalizeViewSnapshot('V', { raw: 'html' })).toEqual({ view: 'V', jobs: [] })
  })

  it('does not mutate its input', () => {
    const body = Object.freeze({ jobs: Object.freeze([Object.freeze({ ...running })]) })
    expect(() => normalizeViewSnapshot('V', body)).not.toThrow()
  })
})
